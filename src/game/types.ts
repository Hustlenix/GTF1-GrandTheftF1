export type GamePhase = 'title' | 'playing' | 'paused';

export type CameraMode = 'chase' | 'far' | 'hood';

export type MapViewMode = 'vector3d' | 'satellite';

export interface RouteSummary {
  originName: string;
  destinationName: string;
  distanceText: string;
  durationText: string;
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  boost: boolean;
}

export interface CarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians, 0 faces -Z
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  pitch: number; // body pitch from accel/brake/air
  roll: number; // body roll from cornering
  suspensionOffset: number;
  suspensionVel: number;
  grounded: boolean;
  airTime: number;
  nitro: number; // 0..100
  isBoosting: boolean;
  driftIntensity: number; // 0..1
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number;
}

export interface BuildingDef {
  id: string;
  chunkKey: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  style: 0 | 1 | 2; // 0: glass tower, 1: mid-rise concrete, 2: stepped penthouse
  colorHex: number;
  hasCap: boolean;
  hasPodium: boolean;
}

export interface TreeDef {
  chunkKey: string;
  x: number;
  z: number;
  scale: number;
  rotation: number;
  kind: 'palm' | 'cypress';
  tintHex: number;
}

export interface PropDef {
  chunkKey: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  kind: 'lamp' | 'bollard' | 'rock';
  scale: number;
}

export interface RampDef {
  id: string;
  chunkKey: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  yaw: number; // direction ramp climbs toward
}

export interface StuntRingDef {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  collected: boolean;
  cooldown: number;
}

export interface NitroCanisterDef {
  id: string;
  x: number;
  y: number;
  z: number;
  cooldown: number;
}

export interface WorldChunk {
  cx: number;
  cz: number;
  key: string;
  buildings: BuildingDef[];
  trees: TreeDef[];
  props: PropDef[];
  ramps: RampDef[];
}

export interface HudSnapshot {
  speedKmh: number;
  nitro: number;
  isBoosting: boolean;
  isDrifting: boolean;
  gear: number;
  rpmRatio: number;
  score: number;
  ringsCollected: number;
  totalRings: number;
  airTime: number;
  lastStuntLabel: string;
  districtName: string;
  cameraMode: CameraMode;
  muted: boolean;
  lat: number;
  lng: number;
  headingDeg: number;
  nearestDistanceM: number;
  mapViewMode: MapViewMode;
  vector3dActive: boolean;
  routeSummary: RouteSummary | null;
}

export interface PhysicsStepEvents {
  impactStrength: number; // 0..1
  justLanded: boolean;
  landingStrength: number;
  boostStarted: boolean;
}
