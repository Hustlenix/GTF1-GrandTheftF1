import type { NitroCanisterDef, RampDef, StuntRingDef } from './types';

// Exact center and span from user's Google Maps iframe:
// !1d8219.424248828618!2d77.84849480000003!3d12.725734249999993
export const CITY_CENTER = {
  lat: 12.72573425,
  lng: 77.8484948,
} as const;

export const CITY_SPAN_METERS = 8219.424248828618;
export const CITY_PLAYABLE_RADIUS = 4100; // ~8.2 km diameter exact replica bounds
export const EARTH_RADIUS_M = 6378137;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const COS_CENTER_LAT = Math.cos(CITY_CENTER.lat * DEG_TO_RAD);

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface CityCheckpoint {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  x: number;
  z: number;
  kind: 'landmark' | 'sector';
}

export interface CityCourseData {
  checkpoints: CityCheckpoint[];
  ramps: RampDef[];
  stuntRings: StuntRingDef[];
  nitroCanisters: NitroCanisterDef[];
}

/**
 * Convert Three.js local metric coordinates (x = East, z = South)
 * to geographic coordinates centered on CITY_CENTER.
 */
export function localXZToLatLng(x: number, z: number): LatLngPoint {
  const northMeters = -z;
  const eastMeters = x;
  const lat = CITY_CENTER.lat + (northMeters / EARTH_RADIUS_M) * RAD_TO_DEG;
  const lng = CITY_CENTER.lng + (eastMeters / (EARTH_RADIUS_M * COS_CENTER_LAT)) * RAD_TO_DEG;
  return { lat, lng };
}

/**
 * Convert geographic coordinates to Three.js local metric coordinates (x = East, z = South)
 * relative to CITY_CENTER.
 */
export function latLngToLocalXZ(lat: number, lng: number): { x: number; z: number } {
  const dLatRad = (lat - CITY_CENTER.lat) * DEG_TO_RAD;
  const dLngRad = (lng - CITY_CENTER.lng) * DEG_TO_RAD;
  const eastMeters = dLngRad * EARTH_RADIUS_M * COS_CENTER_LAT;
  const northMeters = dLatRad * EARTH_RADIUS_M;
  return {
    x: eastMeters,
    z: -northMeters,
  };
}

/**
 * Convert Three.js yaw (0 faces -Z North, +PI/2 faces -X West)
 * into Google Maps camera heading in degrees (0 = North, 90 = East, 180 = South, 270 = West).
 */
export function yawToHeadingDeg(yaw: number): number {
  const deg = ((-yaw * RAD_TO_DEG) % 360 + 360) % 360;
  return deg === 0 || deg === 360 ? 0 : deg;
}

/**
 * Convert Google Maps heading in degrees (0 = North, 90 = East) into Three.js yaw.
 */
export function headingDegToYaw(headingDeg: number): number {
  return (-headingDeg * DEG_TO_RAD);
}

/**
 * Compute planar distance in meters between two LatLng points near CITY_CENTER.
 */
export function distanceMetersLatLng(a: LatLngPoint, b: LatLngPoint): number {
  const pa = latLngToLocalXZ(a.lat, a.lng);
  const pb = latLngToLocalXZ(b.lat, b.lng);
  return Math.hypot(pb.x - pa.x, pb.z - pa.z);
}

/**
 * Compute Web Mercator meters per CSS pixel at a given latitude and zoom level.
 */
export function metersPerPixelAtZoom(lat: number, zoom: number): number {
  const worldPixels = 256 * Math.pow(2, zoom);
  return (2 * Math.PI * EARTH_RADIUS_M * Math.cos(lat * DEG_TO_RAD)) / worldPixels;
}

/**
 * Build coordinate-only GPS sectors inside the 8.2 km city bounds as a zero-hallucination
 * fallback before or when Places API data is unavailable.
 */
export function buildDefaultSectorCheckpoints(): CityCheckpoint[] {
  const offsets: Array<{ id: string; name: string; dx: number; dz: number }> = [
    { id: 'sec_center', name: 'Sector 0 · Origin Pin', dx: 0, dz: -180 },
    { id: 'sec_north', name: 'North Sector +650m', dx: 80, dz: -650 },
    { id: 'sec_east', name: 'East Sector +700m', dx: 700, dz: -90 },
    { id: 'sec_south', name: 'South Sector +680m', dx: -110, dz: 680 },
    { id: 'sec_west', name: 'West Sector +720m', dx: -720, dz: 140 },
    { id: 'sec_ne', name: 'NE Perimeter 1.3km', dx: 920, dz: -920 },
    { id: 'sec_sw', name: 'SW Perimeter 1.3km', dx: -950, dz: 900 },
    { id: 'sec_nw', name: 'NW Perimeter 1.4km', dx: -980, dz: -980 },
  ];

  return offsets.map((o) => {
    const ll = localXZToLatLng(o.dx, o.dz);
    return {
      id: o.id,
      name: o.name,
      subtitle: `${ll.lat.toFixed(4)}°N, ${ll.lng.toFixed(4)}°E`,
      lat: ll.lat,
      lng: ll.lng,
      x: o.dx,
      z: o.dz,
      kind: 'sector',
    };
  });
}

/**
 * Generate stunt rings, ramps, and nitro canisters around either live Places landmarks
 * or geometric GPS sectors.
 */
export function buildCityCourseFromCheckpoints(checkpoints: CityCheckpoint[]): CityCourseData {
  const activeCheckpoints = checkpoints.length > 0 ? checkpoints : buildDefaultSectorCheckpoints();
  const stuntRings: StuntRingDef[] = [];
  const ramps: RampDef[] = [];
  const nitroCanisters: NitroCanisterDef[] = [];

  // Always include a launch ramp & opening ring right ahead of spawn so Frame 1 gameplay pops
  ramps.push({
    id: 'city_ramp_origin',
    chunkKey: 'city',
    x: 0,
    z: -48,
    width: 10,
    length: 16,
    height: 4.0,
    yaw: 0,
  });
  stuntRings.push({
    id: 'city_ring_origin',
    x: 0,
    y: 6.8,
    z: -70,
    yaw: 0,
    radius: 5.2,
    collected: false,
    cooldown: 0,
  });
  nitroCanisters.push({
    id: 'city_nitro_origin',
    x: 0,
    y: 1.1,
    z: -24,
    cooldown: 0,
  });

  activeCheckpoints.slice(0, 11).forEach((cp, idx) => {
    const next = activeCheckpoints[(idx + 1) % activeCheckpoints.length];
    const dirX = next.x - cp.x;
    const dirZ = next.z - cp.z;
    const yaw = Math.atan2(-dirX, -dirZ);
    const len = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / len;
    const uz = dirZ / len;

    // Ground/low aerial gate right over the real-world checkpoint
    stuntRings.push({
      id: `city_ring_${cp.id}`,
      x: cp.x,
      y: idx % 3 === 0 ? 5.8 : 3.2,
      z: cp.z,
      yaw,
      radius: 5.5,
      collected: false,
      cooldown: 0,
    });

    // Place a ramp leading toward the checkpoint on every 3rd stop
    if (idx % 3 === 0) {
      ramps.push({
        id: `city_ramp_${cp.id}`,
        chunkKey: 'city',
        x: cp.x - ux * 22,
        z: cp.z - uz * 22,
        width: 10,
        length: 15,
        height: 3.8,
        yaw,
      });
    }

    // Nitro canister halfway to the next checkpoint
    nitroCanisters.push({
      id: `city_nitro_${cp.id}`,
      x: cp.x + ux * Math.min(85, len * 0.35),
      y: 1.1,
      z: cp.z + uz * Math.min(85, len * 0.35),
      cooldown: 0,
    });
  });

  return {
    checkpoints: activeCheckpoints,
    ramps,
    stuntRings,
    nitroCanisters,
  };
}

/**
 * Sample evenly spaced stunt rings, ramps, and nitro canisters along a real road polyline
 * returned by Google Maps Routes API (Route.computeRoutes).
 */
export function buildRouteCourse(path: LatLngPoint[]): {
  stuntRings: StuntRingDef[];
  ramps: RampDef[];
  nitroCanisters: NitroCanisterDef[];
} {
  const stuntRings: StuntRingDef[] = [];
  const ramps: RampDef[] = [];
  const nitroCanisters: NitroCanisterDef[] = [];

  if (path.length < 2) {
    return { stuntRings, ramps, nitroCanisters };
  }

  const pts = path.map((p) => latLngToLocalXZ(p.lat, p.lng));
  let accumDist = 0;
  let nextRingDist = 90;
  let ringCount = 0;

  for (let i = 0; i < pts.length - 1 && ringCount < 12; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 1) continue;

    const ux = (b.x - a.x) / segLen;
    const uz = (b.z - a.z) / segLen;
    const yaw = Math.atan2(-ux, -uz);

    while (accumDist + segLen >= nextRingDist && ringCount < 12) {
      const t = (nextRingDist - accumDist) / segLen;
      const rx = a.x + ux * segLen * t;
      const rz = a.z + uz * segLen * t;
      const isJump = ringCount % 3 === 1;

      if (isJump) {
        ramps.push({
          id: `route_ramp_${ringCount}`,
          chunkKey: 'route',
          x: rx - ux * 20,
          z: rz - uz * 20,
          width: 10,
          length: 15,
          height: 3.8,
          yaw,
        });
      }

      stuntRings.push({
        id: `route_ring_${ringCount}`,
        x: rx,
        y: isJump ? 6.4 : 3.1,
        z: rz,
        yaw,
        radius: 5.4,
        collected: false,
        cooldown: 0,
      });

      nitroCanisters.push({
        id: `route_nitro_${ringCount}`,
        x: rx + ux * 24,
        y: 1.1,
        z: rz + uz * 24,
        cooldown: 0,
      });

      ringCount++;
      nextRingDist += 180;
    }

    accumDist += segLen;
  }

  return { stuntRings, ramps, nitroCanisters };
}

/**
 * Determine nearest checkpoint label and distance string for HUD telemetry.
 */
export function findNearestCheckpoint(
  x: number,
  z: number,
  checkpoints: CityCheckpoint[],
): { name: string; distanceMeters: number } {
  if (checkpoints.length === 0) {
    return {
      name: `${CITY_CENTER.lat.toFixed(4)}°N, ${CITY_CENTER.lng.toFixed(4)}°E`,
      distanceMeters: Math.round(Math.hypot(x, z)),
    };
  }

  let best = checkpoints[0];
  let bestDist = Math.hypot(x - best.x, z - best.z);
  for (let i = 1; i < checkpoints.length; i++) {
    const c = checkpoints[i];
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }

  return {
    name: best.name,
    distanceMeters: Math.round(bestDist),
  };
}
