/// <reference types="google.maps" />
import React, { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiIsLoaded,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import * as THREE from 'three';
import { createAudioEngine } from '../game/audio';
import { createCitySceneBundle, type CitySceneBundle } from '../game/cityScene';
import {
  buildCityCourseFromCheckpoints,
  buildDefaultSectorCheckpoints,
  buildRouteCourse,
  CITY_CENTER,
  CITY_PLAYABLE_RADIUS,
  findNearestCheckpoint,
  headingDegToYaw,
  latLngToLocalXZ,
  localXZToLatLng,
  metersPerPixelAtZoom,
  yawToHeadingDeg,
  type CityCheckpoint,
  type LatLngPoint,
} from '../game/geo';
import { createInitialCityCarState, stepCarPhysics } from '../game/physics';
import type {
  CameraMode,
  CarState,
  GamePhase,
  HudSnapshot,
  InputState,
  MapViewMode,
  NitroCanisterDef,
  RampDef,
  RouteSummary,
  StuntRingDef,
  WorldChunk,
} from '../game/types';

export interface CityArenaController {
  setPhase: (phase: GamePhase) => void;
  restart: () => void;
  toggleMute: () => void;
  cycleCamera: () => void;
  toggleMapViewMode: () => void;
  setCityMapOpen: (open: boolean) => void;
  teleportToLatLng: (lat: number, lng: number, headingDeg?: number) => void;
  plotRouteToCheckpoint: (checkpoint: CityCheckpoint) => Promise<void>;
  clearRoute: () => void;
  setTouchInput: (partial: Partial<InputState>) => void;
}

interface MapsRocketArenaProps {
  initialPhase: GamePhase;
  mapViewMode: MapViewMode;
  isCityMapOpen: boolean;
  checkpoints: CityCheckpoint[];
  onCheckpointsLoaded: (checkpoints: CityCheckpoint[]) => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseRequest: (phase: GamePhase) => void;
  onMapViewModeChange: (mode: MapViewMode) => void;
  onCityMapOpenChange: (open: boolean) => void;
  onControllerReady: (controller: CityArenaController | null) => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError')
  );
}

export const HAS_HARDWARE_WEBGL: boolean = (() => {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

export const MapsRocketArena: React.FC<MapsRocketArenaProps> = ({
  initialPhase,
  mapViewMode,
  isCityMapOpen,
  checkpoints,
  onCheckpointsLoaded,
  onHudUpdate,
  onPhaseRequest,
  onMapViewModeChange,
  onCityMapOpenChange,
  onControllerReady,
}) => {
  const googleMap = useMap('hosur-gp-map');
  const apiLoaded = useApiIsLoaded();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const fallbackMountRef = useRef<HTMLDivElement | null>(null);
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);

  // Guard refs for Places Nearby Search (one-shot, no retry loops)
  const placesFetchedKeyRef = useRef<string>('');
  const placesInFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const autoUpgradedToSatelliteRef = useRef<boolean>(false);

  // Latest React callbacks/props in refs so WebGL loops never tear down on re-render
  const callbacksRef = useRef({
    onCheckpointsLoaded,
    onHudUpdate,
    onPhaseRequest,
    onMapViewModeChange,
    onCityMapOpenChange,
  });
  callbacksRef.current = {
    onCheckpointsLoaded,
    onHudUpdate,
    onPhaseRequest,
    onMapViewModeChange,
    onCityMapOpenChange,
  };

  const mapViewModeRef = useRef<MapViewMode>(mapViewMode);
  mapViewModeRef.current = mapViewMode;

  const isCityMapOpenRef = useRef<boolean>(isCityMapOpen);
  isCityMapOpenRef.current = isCityMapOpen;

  const googleMapRef = useRef<google.maps.Map | null>(null);
  googleMapRef.current = googleMap;

  const routesLibRef = useRef(routesLib);
  routesLibRef.current = routesLib;

  // Authoritative simulation state shared between Path A (WebGLOverlayView) and Path B (Synced Satellite/Fallback)
  const simRef = useRef<{
    car: CarState;
    phase: GamePhase;
    cameraMode: CameraMode;
    score: number;
    ringsCollected: number;
    lastStuntLabel: string;
    stuntLabelTimer: number;
    wasAirborne: boolean;
    peakAirTime: number;
    driftAccumScore: number;
    elapsed: number;
    lastTickMs: number;
    hudAccum: number;
    vfxEmitAccum: number;
    skidAccum: number;
    camHeadingDeg: number;
    checkpoints: CityCheckpoint[];
    ramps: RampDef[];
    stuntRings: StuntRingDef[];
    nitroCanisters: NitroCanisterDef[];
    routeXZ: Array<{ x: number; z: number }>;
    routeSummary: RouteSummary | null;
    emptyChunks: Map<string, WorldChunk>;
    overlayBundle: CitySceneBundle | null;
    fallbackBundle: CitySceneBundle | null;
    lastOverlayDrawMs: number;
    keys: Set<string>;
    touchInput: InputState;
    combinedInput: InputState;
    audio: ReturnType<typeof createAudioEngine> | null;
    syncCourseAll: () => void;
    emitHud: (force?: boolean) => void;
  } | null>(null);

  if (!simRef.current) {
    const initialCheckpoints = buildDefaultSectorCheckpoints();
    const initialCourse = buildCityCourseFromCheckpoints(initialCheckpoints);
    simRef.current = {
      car: createInitialCityCarState(0, 0, 0),
      phase: initialPhase,
      cameraMode: 'chase',
      score: 0,
      ringsCollected: 0,
      lastStuntLabel: '',
      stuntLabelTimer: 0,
      wasAirborne: false,
      peakAirTime: 0,
      driftAccumScore: 0,
      elapsed: 0,
      lastTickMs: performance.now(),
      hudAccum: 0,
      vfxEmitAccum: 0,
      skidAccum: 0,
      camHeadingDeg: 0,
      checkpoints: initialCourse.checkpoints,
      ramps: initialCourse.ramps,
      stuntRings: initialCourse.stuntRings,
      nitroCanisters: initialCourse.nitroCanisters,
      routeXZ: [],
      routeSummary: null,
      emptyChunks: new window.Map<string, WorldChunk>(),
      overlayBundle: null,
      fallbackBundle: null,
      lastOverlayDrawMs: -10000,
      keys: new Set<string>(),
      touchInput: { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false },
      combinedInput: { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false },
      audio: null,
      syncCourseAll: () => {
        const s = simRef.current;
        if (!s) return;
        s.overlayBundle?.syncCourse(s.ramps, s.stuntRings, s.nitroCanisters, s.routeXZ);
        s.fallbackBundle?.syncCourse(s.ramps, s.stuntRings, s.nitroCanisters, s.routeXZ);
      },
      emitHud: (force = false) => {
        const s = simRef.current;
        if (!s) return;
        if (!force && s.hudAccum < 0.08) return;
        s.hudAccum = 0;
        const ll = localXZToLatLng(s.car.x, s.car.z);
        const nearest = findNearestCheckpoint(s.car.x, s.car.z, s.checkpoints);
        const vector3dActive =
          mapViewModeRef.current === 'vector3d' &&
          !isCityMapOpenRef.current &&
          performance.now() - s.lastOverlayDrawMs < 350;
        callbacksRef.current.onHudUpdate({
          speedKmh: s.car.speedKmh,
          nitro: Math.round(s.car.nitro),
          isBoosting: s.car.isBoosting,
          isDrifting: s.car.grounded && s.car.driftIntensity > 0.25,
          gear: s.car.gear,
          rpmRatio: s.car.rpmRatio,
          score: Math.round(s.score),
          ringsCollected: s.ringsCollected,
          totalRings: s.stuntRings.length,
          airTime: Number(s.car.airTime.toFixed(1)),
          lastStuntLabel: s.stuntLabelTimer > 0 ? s.lastStuntLabel : '',
          districtName: nearest.name,
          cameraMode: s.cameraMode,
          muted: s.audio ? s.audio.isMuted() : false,
          lat: ll.lat,
          lng: ll.lng,
          headingDeg: Math.round(yawToHeadingDeg(s.car.yaw)),
          nearestDistanceM: nearest.distanceMeters,
          mapViewMode: mapViewModeRef.current,
          vector3dActive,
          routeSummary: s.routeSummary,
        });
      },
    };
  }

  // Helper: advance simulation once per frame (re-entrant safe across Path A and Path B)
  const stepSimulationOnce = () => {
    const s = simRef.current;
    if (!s) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - s.lastTickMs) / 1000;
    if (rawDt < 0.004) return;
    s.lastTickMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (s.phase !== 'paused' && !isCityMapOpenRef.current) {
      s.elapsed += dt;
    }

    if (s.phase === 'playing' && !isCityMapOpenRef.current) {
      const k = s.keys;
      const ti = s.touchInput;
      const keyThrottle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
      const keyBrake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
      const keyLeft = k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0;
      const keyRight = k.has('KeyD') || k.has('ArrowRight') ? 1 : 0;

      s.combinedInput.throttle = Math.max(keyThrottle, ti.throttle);
      s.combinedInput.brake = Math.max(keyBrake, ti.brake);
      const keySteer = keyLeft - keyRight;
      s.combinedInput.steer = Math.abs(keySteer) > 0 ? keySteer : ti.steer;
      s.combinedInput.handbrake = k.has('Space') || ti.handbrake;
      s.combinedInput.boost =
        k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyN') || ti.boost;

      const events = stepCarPhysics(
        s.car,
        s.combinedInput,
        dt,
        s.ramps,
        s.emptyChunks,
        { boundaryLimit: CITY_PLAYABLE_RADIUS, flatWorld: true },
      );

      if (events.boostStarted) {
        s.audio?.playBoostIgnite();
      }
      if (events.impactStrength > 0.12) {
        s.audio?.playImpact(events.impactStrength);
        s.overlayBundle?.vfx.emitBurst(s.car.x, s.car.y + 0.7, s.car.z, 0xfbbf24, 10, 12);
        s.fallbackBundle?.vfx.emitBurst(s.car.x, s.car.y + 0.7, s.car.z, 0xfbbf24, 10, 12);
      }
      if (events.justLanded && events.landingStrength > 0.2) {
        s.audio?.playImpact(events.landingStrength * 0.7);
        s.overlayBundle?.vfx.emitBurst(s.car.x, s.car.y + 0.25, s.car.z, 0xdbeafe, 8, 8);
        s.fallbackBundle?.vfx.emitBurst(s.car.x, s.car.y + 0.25, s.car.z, 0xdbeafe, 8, 8);
      }

      if (!s.car.grounded) {
        s.wasAirborne = true;
        s.peakAirTime = Math.max(s.peakAirTime, s.car.airTime);
      } else if (s.wasAirborne) {
        if (s.peakAirTime >= 0.65) {
          const airPts = Math.round(s.peakAirTime * 220);
          s.score += airPts;
          s.lastStuntLabel = `BIG AIR +${airPts}`;
          s.stuntLabelTimer = 2.0;
        }
        s.wasAirborne = false;
        s.peakAirTime = 0;
      }

      if (s.car.grounded && s.car.driftIntensity > 0.3 && s.car.speedKmh > 35) {
        const pts = s.car.driftIntensity * 95 * dt;
        s.score += pts;
        s.driftAccumScore += pts;
        if (s.driftAccumScore > 45) {
          s.lastStuntLabel = `DRIFT +${Math.round(s.driftAccumScore)}`;
          s.stuntLabelTimer = 1.4;
        }
      } else {
        s.driftAccumScore = 0;
      }

      if (s.stuntLabelTimer > 0) {
        s.stuntLabelTimer = Math.max(0, s.stuntLabelTimer - dt);
      }

      // Check Stunt Rings & Nitro Canisters
      for (let i = 0; i < s.stuntRings.length; i++) {
        const ring = s.stuntRings[i];
        if (ring.cooldown > 0) {
          ring.cooldown = Math.max(0, ring.cooldown - dt);
          continue;
        }
        const dist = Math.hypot(s.car.x - ring.x, s.car.y + 0.8 - ring.y, s.car.z - ring.z);
        if (dist < ring.radius + 2.2) {
          ring.cooldown = 18;
          if (!ring.collected) {
            ring.collected = true;
            s.ringsCollected++;
          }
          s.car.nitro = Math.min(100, s.car.nitro + 45);
          s.score += 500;
          s.lastStuntLabel = 'CHECKPOINT +500';
          s.stuntLabelTimer = 2.2;
          s.overlayBundle?.vfx.emitBurst(ring.x, ring.y, ring.z, 0xfbbf24, 20, 16);
          s.fallbackBundle?.vfx.emitBurst(ring.x, ring.y, ring.z, 0xfbbf24, 20, 16);
          s.audio?.playRingCollect();
        }
      }

      for (let i = 0; i < s.nitroCanisters.length; i++) {
        const can = s.nitroCanisters[i];
        if (can.cooldown > 0) {
          can.cooldown = Math.max(0, can.cooldown - dt);
          continue;
        }
        const dist = Math.hypot(s.car.x - can.x, s.car.y + 0.8 - can.y, s.car.z - can.z);
        if (dist < 3.8) {
          can.cooldown = 15;
          s.car.nitro = Math.min(100, s.car.nitro + 40);
          s.score += 100;
          s.overlayBundle?.vfx.emitBurst(can.x, can.y + 0.6, can.z, 0x38bdf8, 12, 10);
          s.fallbackBundle?.vfx.emitBurst(can.x, can.y + 0.6, can.z, 0x38bdf8, 12, 10);
          s.audio?.playPickup();
        }
      }

      // Rocket Flames & Drift Smoke / Skidmarks
      s.vfxEmitAccum += dt;
      s.skidAccum += dt;
      const fwdX = -Math.sin(s.car.yaw);
      const fwdZ = -Math.cos(s.car.yaw);
      const rightX = Math.cos(s.car.yaw);
      const rightZ = -Math.sin(s.car.yaw);

      if (s.car.isBoosting && s.vfxEmitAccum >= 0.025) {
        s.vfxEmitAccum = 0;
        for (const sx of [-0.46, 0.46]) {
          const px = s.car.x - fwdX * 3.1 + rightX * sx;
          const py = s.car.y + 0.8 + s.car.suspensionOffset;
          const pz = s.car.z - fwdZ * 3.1 + rightZ * sx;
          s.overlayBundle?.vfx.emitFlame(px, py, pz, -fwdX * 16, 0.35, -fwdZ * 16);
          s.fallbackBundle?.vfx.emitFlame(px, py, pz, -fwdX * 16, 0.35, -fwdZ * 16);
        }
      }

      if (s.car.grounded && s.car.driftIntensity > 0.28 && s.car.speedKmh > 25 && s.skidAccum >= 0.04) {
        s.skidAccum = 0;
        for (const sx of [-1.25, 1.25]) {
          const wx = s.car.x - fwdX * 1.85 + rightX * sx;
          const wz = s.car.z - fwdZ * 1.85 + rightZ * sx;
          s.overlayBundle?.vfx.emitSmoke(wx, s.car.y, wz, s.car.vx, 0, s.car.vz);
          s.overlayBundle?.vfx.emitSkidmark(wx, s.car.y, wz, s.car.yaw);
          s.fallbackBundle?.vfx.emitSmoke(wx, s.car.y, wz, s.car.vx, 0, s.car.vz);
          s.fallbackBundle?.vfx.emitSkidmark(wx, s.car.y, wz, s.car.yaw);
        }
      }

      // Smoothly damp Google Maps camera heading toward car heading
      const targetHeading = yawToHeadingDeg(s.car.yaw);
      let deltaHeading = targetHeading - s.camHeadingDeg;
      while (deltaHeading > 180) deltaHeading -= 360;
      while (deltaHeading < -180) deltaHeading += 360;
      const yawFollowRate = s.car.driftIntensity > 0.35 ? 3.8 : 7.0;
      s.camHeadingDeg = (s.camHeadingDeg + deltaHeading * (1 - Math.exp(-yawFollowRate * dt)) + 360) % 360;

      s.overlayBundle?.vfx.update(dt);
      s.fallbackBundle?.vfx.update(dt);
      s.audio?.updateCarTelemetry(s.car);
      s.hudAccum += dt;
      s.emitHud(false);
    } else if (s.phase === 'title') {
      s.camHeadingDeg = (s.elapsed * 8) % 360;
    }

    const isBraking = s.combinedInput.brake > 0.1 || s.combinedInput.handbrake;
    s.overlayBundle?.carRig.updateVisuals(s.car, isBraking, s.elapsed);
    s.overlayBundle?.updateDynamicProps(s.elapsed, s.stuntRings, s.nitroCanisters);
    s.fallbackBundle?.carRig.updateVisuals(s.car, isBraking, s.elapsed);
    s.fallbackBundle?.updateDynamicProps(s.elapsed, s.stuntRings, s.nitroCanisters);
  };

  // 1. Mount Audio, Keyboard Listeners, and Controller Once
  useEffect(() => {
    const s = simRef.current!;
    const audio = createAudioEngine();
    s.audio = audio;

    function clearInputs() {
      s.keys.clear();
      s.touchInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
    }

    function toggleMute() {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
      s.emitHud(true);
    }

    function cycleCamera() {
      const modes: CameraMode[] = ['chase', 'far', 'hood'];
      s.cameraMode = modes[(modes.indexOf(s.cameraMode) + 1) % modes.length];
      s.emitHud(true);
    }

    function toggleMapViewMode() {
      const next: MapViewMode = mapViewModeRef.current === 'vector3d' ? 'satellite' : 'vector3d';
      callbacksRef.current.onMapViewModeChange(next);
      s.emitHud(true);
    }

    function teleportToLatLng(lat: number, lng: number, headingDeg?: number) {
      const pos = latLngToLocalXZ(lat, lng);
      const yaw = headingDeg !== undefined ? headingDegToYaw(headingDeg) : s.car.yaw;
      s.car = createInitialCityCarState(pos.x, pos.z, yaw);
      s.camHeadingDeg = yawToHeadingDeg(yaw);
      s.overlayBundle?.carRig.updateVisuals(s.car, false, s.elapsed);
      s.fallbackBundle?.carRig.updateVisuals(s.car, false, s.elapsed);
      s.emitHud(true);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
      }
      audio.unlock();

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (isCityMapOpenRef.current) {
          callbacksRef.current.onCityMapOpenChange(false);
          return;
        }
        if (s.phase === 'playing') callbacksRef.current.onPhaseRequest('paused');
        else if (s.phase === 'paused') callbacksRef.current.onPhaseRequest('playing');
        return;
      }
      if (e.code === 'KeyM') {
        toggleMute();
        return;
      }
      if (e.code === 'KeyG' || e.code === 'Tab') {
        if (s.phase === 'playing') {
          clearInputs();
          callbacksRef.current.onCityMapOpenChange(!isCityMapOpenRef.current);
        }
        return;
      }
      if (e.code === 'KeyV' && s.phase === 'playing') {
        toggleMapViewMode();
        return;
      }
      if (e.code === 'KeyC' && s.phase === 'playing') {
        cycleCamera();
        return;
      }
      if (e.code === 'KeyR' && s.phase === 'playing') {
        s.car = createInitialCityCarState(0, 0, 0);
        s.camHeadingDeg = 0;
        s.emitHud(true);
        return;
      }
      s.keys.add(e.code);
    }

    function onKeyUp(e: KeyboardEvent) {
      s.keys.delete(e.code);
    }

    function onVisibilityChange() {
      if (document.hidden) clearInputs();
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const controller: CityArenaController = {
      setPhase: (nextPhase) => {
        s.phase = nextPhase;
        audio.setPaused(nextPhase !== 'playing');
        if (nextPhase === 'playing') {
          audio.unlock();
          clearInputs();
          s.lastTickMs = performance.now();
          s.emitHud(true);
        }
      },
      restart: () => {
        audio.unlock();
        s.car = createInitialCityCarState(0, 0, 0);
        s.camHeadingDeg = 0;
        s.score = 0;
        s.ringsCollected = 0;
        s.lastStuntLabel = '';
        s.stuntLabelTimer = 0;
        for (const r of s.stuntRings) {
          r.collected = false;
          r.cooldown = 0;
        }
        for (const c of s.nitroCanisters) {
          c.cooldown = 0;
        }
        s.syncCourseAll();
        s.emitHud(true);
      },
      toggleMute,
      cycleCamera,
      toggleMapViewMode,
      setCityMapOpen: (open) => {
        clearInputs();
        callbacksRef.current.onCityMapOpenChange(open);
        s.emitHud(true);
      },
      teleportToLatLng,
      plotRouteToCheckpoint: async (checkpoint) => {
        const map = googleMapRef.current;
        const activeRoutesLib = routesLibRef.current;
        if (!activeRoutesLib || !map) return;
        const origin = localXZToLatLng(s.car.x, s.car.z);
        const dest = { lat: checkpoint.lat, lng: checkpoint.lng };
        try {
          const { routes } = await activeRoutesLib.Route.computeRoutes({
            origin,
            destination: dest,
            travelMode: activeRoutesLib.TravelMode?.DRIVING ?? ('DRIVING' as google.maps.TravelMode),
            fields: ['path', 'distanceMeters', 'localizedValues'],
          });
          const route = routes?.[0];
          if (!route || !route.path || route.path.length < 2) return;

          // Clear existing route polyline safely
          if (routePolylineRef.current) {
            routePolylineRef.current.setMap(null);
            routePolylineRef.current = null;
          }

          const polylines = route.createPolylines();
          const primaryPoly = polylines?.[0];
          if (primaryPoly) {
            primaryPoly.setOptions({
              strokeColor: '#38bdf8',
              strokeOpacity: 0.92,
              strokeWeight: 6,
            });
            primaryPoly.setMap(map);
            routePolylineRef.current = primaryPoly;
          }

          const pathPoints: LatLngPoint[] = route.path.map((pt) => ({
            lat: Number(typeof (pt as unknown as { lat: unknown }).lat === 'function' ? (pt as unknown as { lat: () => number }).lat() : pt.lat),
            lng: Number(typeof (pt as unknown as { lng: unknown }).lng === 'function' ? (pt as unknown as { lng: () => number }).lng() : pt.lng),
          }));
          const routeCourse = buildRouteCourse(pathPoints);
          if (routeCourse.stuntRings.length > 0) {
            s.ramps = routeCourse.ramps;
            s.stuntRings = routeCourse.stuntRings;
            s.nitroCanisters = routeCourse.nitroCanisters;
            s.ringsCollected = 0;
          }
          s.routeXZ = pathPoints.map((p) => latLngToLocalXZ(p.lat, p.lng));

          // Face car toward first road segment at origin
          if (s.routeXZ.length >= 2) {
            const p0 = s.routeXZ[0];
            const p1 = s.routeXZ[1];
            const yaw = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
            s.car = createInitialCityCarState(p0.x, p0.z, yaw);
            s.camHeadingDeg = yawToHeadingDeg(yaw);
          }

          const distText =
            route.localizedValues?.distance ??
            (route.distanceMeters ? `${(route.distanceMeters / 1000).toFixed(1)} km` : 'Route Ready');
          const durText = route.localizedValues?.duration ?? 'Street Circuit';

          s.routeSummary = {
            originName: 'Current GPS',
            destinationName: checkpoint.name,
            distanceText: distText,
            durationText: durText,
          };
          s.syncCourseAll();
          s.emitHud(true);
        } catch (err) {
          console.error('Routes API error:', err);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
        }
      },
      clearRoute: () => {
        if (routePolylineRef.current) {
          routePolylineRef.current.setMap(null);
          routePolylineRef.current = null;
        }
        const course = buildCityCourseFromCheckpoints(s.checkpoints);
        s.ramps = course.ramps;
        s.stuntRings = course.stuntRings;
        s.nitroCanisters = course.nitroCanisters;
        s.ringsCollected = 0;
        s.routeXZ = [];
        s.routeSummary = null;
        s.syncCourseAll();
        s.emitHud(true);
      },
      setTouchInput: (partial) => {
        Object.assign(s.touchInput, partial);
      },
    };

    onControllerReady(controller);
    s.emitHud(true);

    return () => {
      onControllerReady(null);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (routePolylineRef.current) {
        routePolylineRef.current.setMap(null);
        routePolylineRef.current = null;
      }
      audio.dispose();
      s.audio = null;
    };
  }, [onControllerReady]);

  // 2. Fetch real nearby Hosur landmarks ONCE via Places API (New) SearchNearby
  useEffect(() => {
    if (!placesLib || !apiLoaded) return;
    const requestKey = `${CITY_CENTER.lat.toFixed(5)},${CITY_CENTER.lng.toFixed(5)}`;
    if (placesFetchedKeyRef.current === requestKey) return;
    if (placesInFlightRef.current && placesInFlightRef.current.key === requestKey) return;

    let cancelled = false;
    const promise = (async () => {
      try {
        const { places } = await placesLib.Place.searchNearby({
          fields: ['id', 'displayName', 'location', 'primaryTypeDisplayName'],
          locationRestriction: {
            center: { lat: CITY_CENTER.lat, lng: CITY_CENTER.lng },
            radius: 3400,
          },
          maxResultCount: 14,
        });
        if (cancelled) return;
        placesFetchedKeyRef.current = requestKey;

        const valid = (places ?? []).filter((p) => p.location != null && p.displayName);
        if (valid.length === 0) return;

        const mapped: CityCheckpoint[] = valid.map((p, idx) => {
          const loc = p.location!;
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          const xz = latLngToLocalXZ(lat, lng);
          return {
            id: p.id || `place_${idx}`,
            name: p.displayName || 'City Landmark',
            subtitle: p.primaryTypeDisplayName || `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`,
            lat,
            lng,
            x: xz.x,
            z: xz.z,
            kind: 'landmark',
          };
        });

        const s = simRef.current;
        if (s) {
          const course = buildCityCourseFromCheckpoints(mapped);
          s.checkpoints = course.checkpoints;
          // Only overwrite active rings/ramps if user hasn't plotted a custom Route circuit
          if (s.routeXZ.length === 0) {
            s.ramps = course.ramps;
            s.stuntRings = course.stuntRings;
            s.nitroCanisters = course.nitroCanisters;
            s.ringsCollected = 0;
            s.syncCourseAll();
          }
          s.emitHud(true);
        }
        callbacksRef.current.onCheckpointsLoaded(mapped);
      } catch (err) {
        placesFetchedKeyRef.current = requestKey; // Latch on error: never auto-retry
        console.error('Places searchNearby error:', err);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      } finally {
        placesInFlightRef.current = null;
      }
    })();

    placesInFlightRef.current = { key: requestKey, promise };
    return () => {
      cancelled = true;
    };
  }, [placesLib, apiLoaded]);

  // 3. Attach Google Maps WebGLOverlayView (Path A: 3D Vector Basemap + Three.js F1 Car)
  useEffect(() => {
    if (!googleMap || !apiLoaded) return;

    const s = simRef.current!;
    let overlayRenderer: THREE.WebGLRenderer | null = null;
    let overlayCamera: THREE.PerspectiveCamera | null = null;
    let overlayBundle: CitySceneBundle | null = null;

    const overlay = new google.maps.WebGLOverlayView();

    overlay.onAdd = () => {
      overlayBundle = createCitySceneBundle(true);
      overlayBundle.setCarScale(1.35);
      overlayBundle.syncCourse(s.ramps, s.stuntRings, s.nitroCanisters, s.routeXZ);
      s.overlayBundle = overlayBundle;
      overlayCamera = new THREE.PerspectiveCamera();
    };

    overlay.onContextRestored = ({ gl }) => {
      overlayRenderer = new THREE.WebGLRenderer({
        canvas: gl.canvas,
        context: gl,
        ...(gl.getContextAttributes() || {}),
      });
      overlayRenderer.autoClear = false;
      overlayRenderer.outputColorSpace = THREE.SRGBColorSpace;
      overlay.requestRedraw();
    };

    overlay.onDraw = ({ transformer }) => {
      if (!overlayRenderer || !overlayCamera || !overlayBundle) return;

      if (mapViewModeRef.current !== 'vector3d' || isCityMapOpenRef.current) {
        overlayRenderer.resetState();
        return;
      }

      s.lastOverlayDrawMs = performance.now();
      stepSimulationOnce();

      const carLL = localXZToLatLng(s.car.x, s.car.z);
      const targetTilt = s.cameraMode === 'hood' ? 75 : s.cameraMode === 'far' ? 58 : 67.5;
      const targetZoom =
        (s.cameraMode === 'hood' ? 20.1 : s.cameraMode === 'far' ? 18.3 : 19.2) -
        (s.car.isBoosting ? 0.35 : 0);

      googleMap.moveCamera({
        center: carLL,
        heading: s.camHeadingDeg,
        tilt: targetTilt,
        zoom: targetZoom,
      });

      const matrix = transformer.fromLatLngAltitude({
        lat: CITY_CENTER.lat,
        lng: CITY_CENTER.lng,
        altitude: 0,
      });
      overlayCamera.projectionMatrix.fromArray(matrix);

      overlayRenderer.render(overlayBundle.scene, overlayCamera);
      overlayRenderer.resetState();

      if (s.phase !== 'paused') {
        overlay.requestRedraw();
      }
    };

    overlay.onContextLost = () => {
      overlayRenderer?.dispose();
      overlayRenderer = null;
    };

    overlay.onRemove = () => {
      overlayRenderer?.dispose();
      overlayRenderer = null;
      overlayBundle?.dispose();
      overlayBundle = null;
      s.overlayBundle = null;
    };

    let overlayAttached = false;
    const syncOverlayAttachment = () => {
      const rt = googleMap.getRenderingType();
      if (
        rt === google.maps.RenderingType.RASTER &&
        !autoUpgradedToSatelliteRef.current &&
        mapViewModeRef.current === 'vector3d'
      ) {
        autoUpgradedToSatelliteRef.current = true;
        callbacksRef.current.onMapViewModeChange('satellite');
      }
      const shouldAttach =
        rt === google.maps.RenderingType.VECTOR && mapViewModeRef.current === 'vector3d';
      if (shouldAttach && !overlayAttached) {
        overlayAttached = true;
        overlay.setMap(googleMap);
      } else if (!shouldAttach && overlayAttached) {
        overlayAttached = false;
        overlay.setMap(null);
      }
    };

    syncOverlayAttachment();
    const rtListener = googleMap.addListener('renderingtype_changed', syncOverlayAttachment);

    // Click-to-teleport on map when City Radar (8.2km overview) is open
    const clickListener = googleMap.addListener('click', (ev: google.maps.MapMouseEvent) => {
      if (!isCityMapOpenRef.current || !ev.latLng) return;
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      const pos = latLngToLocalXZ(lat, lng);
      s.car = createInitialCityCarState(pos.x, pos.z, s.car.yaw);
      s.emitHud(true);
      callbacksRef.current.onCityMapOpenChange(false);
    });

    return () => {
      google.maps.event.removeListener(rtListener);
      google.maps.event.removeListener(clickListener);
      if (overlayAttached) {
        overlay.setMap(null);
      }
    };
  }, [googleMap, apiLoaded]);

  // 4. Synced Satellite / Raster / Software-WebGL Fallback Three.js Layer (Path B)
  useEffect(() => {
    const container = fallbackMountRef.current;
    if (!container) return;
    const s = simRef.current!;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(renderer.domElement);

    const bundle = createCitySceneBundle(false);
    bundle.setCarScale(2.75);
    bundle.syncCourse(s.ramps, s.stuntRings, s.nitroCanisters, s.routeXZ);
    s.fallbackBundle = bundle;

    // Subtle procedural asphalt grid used ONLY if Google Maps tiles haven't loaded yet
    const offlineGrid = new THREE.GridHelper(1600, 32, 0x38bdf8, 0x1e293b);
    offlineGrid.position.y = -0.05;
    offlineGrid.visible = false;
    bundle.scene.add(offlineGrid);

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 1, 2500);
    const lookTarget = new THREE.Vector3();

    function onResize() {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function renderFallbackTick() {
      if (disposed) return;
      const nowMs = performance.now();
      const overlayHealthy =
        mapViewModeRef.current === 'vector3d' &&
        !isCityMapOpenRef.current &&
        nowMs - s.lastOverlayDrawMs < 350;

      if (isCityMapOpenRef.current || overlayHealthy) {
        renderer.domElement.style.opacity = '0';
      } else {
        renderer.domElement.style.opacity = '1';
        stepSimulationOnce();

        const map = googleMapRef.current;
        const carLL = localXZToLatLng(s.car.x, s.car.z);
        const driveZoom = s.cameraMode === 'hood' ? 20 : s.cameraMode === 'far' ? 18 : 19;

        if (map) {
          offlineGrid.visible = false;
          renderer.setClearColor(0x000000, 0);
          try {
            if (map.getRenderingType() === google.maps.RenderingType.VECTOR) {
              map.moveCamera({
                center: carLL,
                zoom: driveZoom,
                tilt: 0,
                heading: 0,
              });
            } else {
              map.setCenter(carLL);
              map.setZoom(driveZoom);
            }
          } catch {
            map.setCenter(carLL);
            map.setZoom(driveZoom);
          }
        } else {
          offlineGrid.visible = true;
          offlineGrid.position.set(
            Math.round(s.car.x / 50) * 50,
            -0.05,
            Math.round(s.car.z / 50) * 50,
          );
          renderer.setClearColor(0x0b1120, 1);
        }

        // Exact Web Mercator pixel-to-meter alignment over Google Satellite / Raster tiles
        const h = container?.clientHeight || window.innerHeight;
        const mpp = metersPerPixelAtZoom(carLL.lat, driveZoom);
        const visibleHeightMeters = h * mpp;
        const halfFovRad = THREE.MathUtils.degToRad(18);
        const camH = visibleHeightMeters / (2 * Math.tan(halfFovRad));

        camera.position.set(s.car.x, camH, s.car.z);
        lookTarget.set(s.car.x, 0, s.car.z);
        camera.lookAt(lookTarget);

        renderer.render(bundle.scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(renderFallbackTick);
      } else {
        frameId = requestAnimationFrame(renderFallbackTick);
      }
    }

    if (isSoftwareGl) {
      renderFallbackTick();
    } else {
      frameId = requestAnimationFrame(renderFallbackTick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      bundle.dispose();
      s.fallbackBundle = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 5. Switch Google Map camera cleanly when entering / exiting the 8.2 km City Radar Overview
  useEffect(() => {
    const map = googleMap;
    if (!map) return;
    const isVector = map.getRenderingType() === google.maps.RenderingType.VECTOR;
    if (isCityMapOpen) {
      if (isVector) {
        map.moveCamera({
          center: CITY_CENTER,
          zoom: 13.8, // Full ~8.2 km view matching user's iframe!
          tilt: 0,
          heading: 0,
        });
      } else {
        map.setCenter(CITY_CENTER);
        map.setZoom(13.8);
      }
    } else if (simRef.current) {
      const s = simRef.current;
      const carLL = localXZToLatLng(s.car.x, s.car.z);
      if (isVector && mapViewMode === 'vector3d') {
        map.moveCamera({
          center: carLL,
          zoom: 19.2,
          tilt: 67.5,
          heading: s.camHeadingDeg,
        });
      } else {
        map.setCenter(carLL);
        map.setZoom(19);
      }
    }
  }, [googleMap, isCityMapOpen, mapViewMode]);

  const activeMapTypeId = isCityMapOpen || mapViewMode === 'satellite' ? 'hybrid' : 'roadmap';
  const sim = simRef.current!;
  const carLatLng = localXZToLatLng(sim.car.x, sim.car.z);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <div className="h-full w-full">
        <GoogleMap
          id="hosur-gp-map"
          mapId="DEMO_MAP_ID"
          renderingType={HAS_HARDWARE_WEBGL ? 'VECTOR' : 'RASTER'}
          mapTypeId={activeMapTypeId}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={CITY_CENTER}
          defaultZoom={19}
          defaultTilt={HAS_HARDWARE_WEBGL ? 67.5 : 0}
          defaultHeading={0}
          disableDefaultUI
          gestureHandling={isCityMapOpen ? 'greedy' : 'none'}
          keyboardShortcuts={isCityMapOpen}
          clickableIcons={false}
          className="h-full w-full"
        >
          {isCityMapOpen && (
            <>
              {/* Live F1 Rocket Car Marker */}
              <AdvancedMarker position={carLatLng} title="F1 Rocket Car">
                <Pin
                  background="#dc2626"
                  borderColor="#ffffff"
                  glyphColor="#ffffff"
                  glyphText="F1"
                />
              </AdvancedMarker>

              {/* Real Hosur Landmarks from Places API (New) */}
              {checkpoints.map((cp, idx) => (
                <AdvancedMarker
                  key={cp.id}
                  position={{ lat: cp.lat, lng: cp.lng }}
                  title={cp.name}
                  onClick={() => {
                    const pos = latLngToLocalXZ(cp.lat, cp.lng);
                    sim.car = createInitialCityCarState(pos.x, pos.z, sim.car.yaw);
                    sim.emitHud(true);
                    callbacksRef.current.onCityMapOpenChange(false);
                  }}
                >
                  <Pin
                    background="#0284c7"
                    borderColor="#e0f2fe"
                    glyphColor="#ffffff"
                    glyphText={String(idx + 1)}
                  />
                </AdvancedMarker>
              ))}
            </>
          )}
        </GoogleMap>
      </div>

      {/* Synced Satellite / Raster / Software-GL Three.js F1 Rocket Overlay */}
      <div
        ref={fallbackMountRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    </div>
  );
};
