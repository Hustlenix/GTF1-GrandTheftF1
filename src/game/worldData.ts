import type {
  BuildingDef,
  NitroCanisterDef,
  PropDef,
  RampDef,
  StuntRingDef,
  TreeDef,
  WorldChunk,
} from './types';

export const WORLD_HALF_SIZE = 300;
export const CHUNK_SIZE = 100;
export const CHUNK_MIN = -3;
export const CHUNK_MAX = 2; // chunks cover [-300, 300) on X and Z (6x6 = 36 chunks)
export const ROAD_SPACING = 100;
export const ROAD_WIDTH = 18;
export const SIDEWALK_WIDTH = 4;

// Deterministic PRNG (Mulberry32)
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getChunkCoord(val: number): number {
  return Math.max(CHUNK_MIN, Math.min(CHUNK_MAX, Math.floor(val / CHUNK_SIZE)));
}

export function getChunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function getActiveChunkKeys(x: number, z: number, radiusChunks = 1): string[] {
  const centerCx = getChunkCoord(x);
  const centerCz = getChunkCoord(z);
  const keys: string[] = [];
  for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      if (cx >= CHUNK_MIN && cx <= CHUNK_MAX && cz >= CHUNK_MIN && cz <= CHUNK_MAX) {
        keys.push(getChunkKey(cx, cz));
      }
    }
  }
  return keys;
}

export function isOnRoad(x: number, z: number): boolean {
  const halfRoad = ROAD_WIDTH * 0.5 + SIDEWALK_WIDTH;
  const modX = Math.abs(((x + ROAD_SPACING * 0.5) % ROAD_SPACING + ROAD_SPACING) % ROAD_SPACING - ROAD_SPACING * 0.5);
  const modZ = Math.abs(((z + ROAD_SPACING * 0.5) % ROAD_SPACING + ROAD_SPACING) % ROAD_SPACING - ROAD_SPACING * 0.5);
  return modX < halfRoad || modZ < halfRoad;
}

export function getDistrictName(x: number, z: number): string {
  if (z > 205 || z < -215 || x < -225 || x > 225) {
    return 'Pacific Bayfront';
  }
  if (Math.abs(x) < 110 && Math.abs(z) < 110) {
    return 'Downtown Core';
  }
  if (x >= 100) {
    return 'Sunset Strip';
  }
  if (z <= -100) {
    return 'Palms Heights';
  }
  return 'Harbor District';
}

export interface WorldLayout {
  chunks: Map<string, WorldChunk>;
  allRamps: RampDef[];
  stuntRings: StuntRingDef[];
  nitroCanisters: NitroCanisterDef[];
}

const BUILDING_PALETTES = {
  downtown: [0x2c3b4f, 0x3b4d63, 0x1e2c3d, 0x4b5c70, 0x364654],
  midrise: [0xd9cbb8, 0xc8b8a3, 0x9aa5b1, 0xb8a391, 0x82919e],
  coastal: [0xe6dcd0, 0xd4c5b2, 0xb7cad4, 0xcfa98e],
};

const FOLIAGE_TINTS = [0x4c9a3d, 0x5ca945, 0x3f8a36, 0x67b34a, 0x458e40];

export function buildOpenWorld(): WorldLayout {
  const chunks = new Map<string, WorldChunk>();
  const allRamps: RampDef[] = [];

  // Hand-placed signature stunt ramps along wide boulevards & coastal jump lines
  const signatureRamps: Omit<RampDef, 'chunkKey'>[] = [
    // Spawn vista ramp right down Central Boulevard (-Z)
    { id: 'ramp_central_1', x: 0, z: -28, width: 10, length: 16, height: 4.2, yaw: 0 },
    // Downtown return ramp
    { id: 'ramp_central_2', x: 0, z: -135, width: 10, length: 16, height: 4.8, yaw: Math.PI },
    // East Sunset Strip jump
    { id: 'ramp_east_1', x: 100, z: 32, width: 10, length: 16, height: 4.5, yaw: 0 },
    { id: 'ramp_east_2', x: 138, z: 0, width: 10, length: 15, height: 4.0, yaw: -Math.PI / 2 },
    // West Harbor jump
    { id: 'ramp_west_1', x: -100, z: -40, width: 10, length: 16, height: 4.6, yaw: 0 },
    { id: 'ramp_west_2', x: -52, z: 100, width: 10, length: 15, height: 4.0, yaw: Math.PI / 2 },
    // South Bayfront coastal launch
    { id: 'ramp_bay_1', x: 0, z: 162, width: 11, length: 17, height: 5.0, yaw: Math.PI },
    { id: 'ramp_bay_2', x: 100, z: 168, width: 10, length: 16, height: 4.6, yaw: Math.PI },
    // North Palms Heights double jump
    { id: 'ramp_north_1', x: -100, z: -158, width: 10, length: 16, height: 4.4, yaw: 0 },
    { id: 'ramp_north_2', x: 100, z: -152, width: 10, length: 16, height: 4.4, yaw: Math.PI },
  ];

  for (let cx = CHUNK_MIN; cx <= CHUNK_MAX; cx++) {
    for (let cz = CHUNK_MIN; cz <= CHUNK_MAX; cz++) {
      const key = getChunkKey(cx, cz);
      const rng = createSeededRng((cx + 17) * 73856093 ^ (cz + 31) * 19349663);

      const buildings: BuildingDef[] = [];
      const trees: TreeDef[] = [];
      const props: PropDef[] = [];
      const ramps: RampDef[] = [];

      const chunkMinX = cx * CHUNK_SIZE;
      const chunkMinZ = cz * CHUNK_SIZE;
      const blockCenterX = chunkMinX + CHUNK_SIZE * 0.5;
      const blockCenterZ = chunkMinZ + CHUNK_SIZE * 0.5;

      const isDowntown = Math.abs(blockCenterX) < 110 && Math.abs(blockCenterZ) < 110;
      const isOuterCoast =
        Math.abs(blockCenterX) > 220 || Math.abs(blockCenterZ) > 220;

      // Streetlights along the road borders inside this chunk
      for (const offset of [-32, 0, 32]) {
        const lx = chunkMinX + offset;
        const lz = chunkMinZ + offset;
        // North-south road edge lamps
        if (Math.abs(chunkMinX) <= 200) {
          props.push({
            chunkKey: key,
            x: chunkMinX + ROAD_WIDTH * 0.5 + 1.5,
            y: 0,
            z: blockCenterZ + offset,
            rotation: Math.PI / 2,
            kind: 'lamp',
            scale: 1,
          });
        }
        // East-west road edge lamps
        if (Math.abs(chunkMinZ) <= 200) {
          props.push({
            chunkKey: key,
            x: blockCenterX + offset,
            y: 0,
            z: chunkMinZ + ROAD_WIDTH * 0.5 + 1.5,
            rotation: 0,
            kind: 'lamp',
            scale: 1,
          });
        }
        // Corner bollards at intersections
        if (offset === 0 && Math.abs(chunkMinX) <= 200 && Math.abs(chunkMinZ) <= 200) {
          props.push({
            chunkKey: key,
            x: chunkMinX + ROAD_WIDTH * 0.5 + 1.8,
            y: 0,
            z: chunkMinZ + ROAD_WIDTH * 0.5 + 1.8,
            rotation: 0,
            kind: 'bollard',
            scale: 1,
          });
        }
        void lx;
        void lz;
      }

      if (isOuterCoast) {
        // Coastal palms, cypress groves & natural rock outcrops around outer perimeter
        for (let i = 0; i < 8; i++) {
          const tx = blockCenterX + (rng() - 0.5) * 68;
          const tz = blockCenterZ + (rng() - 0.5) * 68;
          if (isOnRoad(tx, tz)) continue;
          trees.push({
            chunkKey: key,
            x: tx,
            z: tz,
            scale: 0.85 + rng() * 0.35,
            rotation: rng() * Math.PI * 2,
            kind: rng() > 0.35 ? 'palm' : 'cypress',
            tintHex: FOLIAGE_TINTS[Math.floor(rng() * FOLIAGE_TINTS.length)],
          });
        }
        for (let i = 0; i < 5; i++) {
          const rx = blockCenterX + (rng() - 0.5) * 76;
          const rz = blockCenterZ + (rng() - 0.5) * 76;
          if (isOnRoad(rx, rz)) continue;
          props.push({
            chunkKey: key,
            x: rx,
            y: 0,
            z: rz,
            rotation: rng() * Math.PI * 2,
            kind: 'rock',
            scale: 1.4 + rng() * 2.4,
          });
        }
      } else {
        // City block quadrants inside [chunkMinX + 14 .. chunkMinX + 86]
        // Leave clear central avenue & plaza pockets for drifting
        const slots = [
          { ox: 30, oz: 30 },
          { ox: 70, oz: 30 },
          { ox: 30, oz: 70 },
          { ox: 70, oz: 70 },
        ];

        const isParkBlock = !isDowntown && (cx + cz * 2) % 5 === 0;

        if (isParkBlock) {
          // Urban park plaza with palm/cypress cluster and open drift space
          for (let i = 0; i < 10; i++) {
            const tx = blockCenterX + (rng() - 0.5) * 58;
            const tz = blockCenterZ + (rng() - 0.5) * 58;
            if (isOnRoad(tx, tz)) continue;
            trees.push({
              chunkKey: key,
              x: tx,
              z: tz,
              scale: 0.88 + rng() * 0.3,
              rotation: rng() * Math.PI * 2,
              kind: rng() > 0.45 ? 'palm' : 'cypress',
              tintHex: FOLIAGE_TINTS[Math.floor(rng() * FOLIAGE_TINTS.length)],
            });
          }
        } else {
          for (let sIdx = 0; sIdx < slots.length; sIdx++) {
            const slot = slots[sIdx];
            const bx = chunkMinX + slot.ox + (rng() - 0.5) * 3;
            const bz = chunkMinZ + slot.oz + (rng() - 0.5) * 3;
            const width = isDowntown ? 18 + rng() * 8 : 15 + rng() * 9;
            const depth = isDowntown ? 18 + rng() * 8 : 15 + rng() * 9;
            const height = isDowntown
              ? 36 + rng() * 58
              : 12 + rng() * 22;

            const palette = isDowntown
              ? BUILDING_PALETTES.downtown
              : blockCenterX > 80
                ? BUILDING_PALETTES.coastal
                : BUILDING_PALETTES.midrise;

            const style = (isDowntown ? (rng() > 0.4 ? 0 : 2) : rng() > 0.5 ? 1 : 2) as 0 | 1 | 2;
            buildings.push({
              id: `b_${cx}_${cz}_${sIdx}`,
              chunkKey: key,
              x: bx,
              z: bz,
              width,
              depth,
              height,
              style,
              colorHex: palette[Math.floor(rng() * palette.length)],
              hasCap: height > 24 || rng() > 0.45,
              hasPodium: isDowntown || rng() > 0.5,
            });
          }

          // Boulevard palm trees along sidewalks
          for (let t = 0; t < 4; t++) {
            const side = t % 2 === 0 ? 15 : 85;
            const along = 25 + t * 14;
            const tx = chunkMinX + side;
            const tz = chunkMinZ + along;
            if (!isOnRoad(tx, tz)) {
              trees.push({
                chunkKey: key,
                x: tx,
                z: tz,
                scale: 0.85 + rng() * 0.28,
                rotation: rng() * Math.PI * 2,
                kind: 'palm',
                tintHex: FOLIAGE_TINTS[Math.floor(rng() * FOLIAGE_TINTS.length)],
              });
            }
          }
        }
      }

      chunks.set(key, {
        cx,
        cz,
        key,
        buildings,
        trees,
        props,
        ramps,
      });
    }
  }

  for (const r of signatureRamps) {
    const cx = getChunkCoord(r.x);
    const cz = getChunkCoord(r.z);
    const key = getChunkKey(cx, cz);
    const ramp: RampDef = { ...r, chunkKey: key };
    allRamps.push(ramp);
    chunks.get(key)?.ramps.push(ramp);
  }

  // Floating Stunt Rings paired with ramps + skyline drift corridors
  const stuntRings: StuntRingDef[] = [
    { id: 'ring_1', x: 0, y: 7.5, z: -48, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_2', x: 0, y: 8.2, z: -114, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_3', x: 100, y: 7.8, z: 12, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_4', x: 158, y: 7.2, z: 0, yaw: Math.PI / 2, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_5', x: -100, y: 7.8, z: -60, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_6', x: -72, y: 7.2, z: 100, yaw: Math.PI / 2, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_7', x: 0, y: 8.4, z: 184, yaw: 0, radius: 5.5, collected: false, cooldown: 0 },
    { id: 'ring_8', x: 100, y: 7.8, z: 188, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_9', x: -100, y: 7.6, z: -178, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    { id: 'ring_10', x: 100, y: 7.6, z: -132, yaw: 0, radius: 5.2, collected: false, cooldown: 0 },
    // Ground-level high-speed drift gate rings
    { id: 'ring_11', x: 50, y: 3.2, z: 0, yaw: Math.PI / 2, radius: 4.8, collected: false, cooldown: 0 },
    { id: 'ring_12', x: -50, y: 3.2, z: 0, yaw: Math.PI / 2, radius: 4.8, collected: false, cooldown: 0 },
  ];

  const nitroCanisters: NitroCanisterDef[] = [
    { id: 'nitro_1', x: 0, y: 1.1, z: -8, cooldown: 0 },
    { id: 'nitro_2', x: 0, y: 1.1, z: -82, cooldown: 0 },
    { id: 'nitro_3', x: 100, y: 1.1, z: -50, cooldown: 0 },
    { id: 'nitro_4', x: 100, y: 1.1, z: 80, cooldown: 0 },
    { id: 'nitro_5', x: -100, y: 1.1, z: 45, cooldown: 0 },
    { id: 'nitro_6', x: -100, y: 1.1, z: -105, cooldown: 0 },
    { id: 'nitro_7', x: 0, y: 1.1, z: 118, cooldown: 0 },
    { id: 'nitro_8', x: 50, y: 1.1, z: 100, cooldown: 0 },
    { id: 'nitro_9', x: -50, y: 1.1, z: -100, cooldown: 0 },
    { id: 'nitro_10', x: 185, y: 1.1, z: 100, cooldown: 0 },
    { id: 'nitro_11', x: -185, y: 1.1, z: -100, cooldown: 0 },
    { id: 'nitro_12', x: 0, y: 1.1, z: -200, cooldown: 0 },
  ];

  return { chunks, allRamps, stuntRings, nitroCanisters };
}

export interface GroundSample {
  height: number;
  slopeX: number;
  slopeZ: number;
  onRamp: boolean;
}

export function sampleGroundAt(
  x: number,
  z: number,
  ramps: RampDef[],
  flatWorld = false,
): GroundSample {
  let height = 0;
  let slopeX = 0;
  let slopeZ = 0;
  let onRamp = false;

  // Outer coastline gently slopes down toward water beyond 255m (only in procedural island mode)
  if (!flatWorld) {
    const maxEdge = Math.max(Math.abs(x), Math.abs(z));
    if (maxEdge > 255) {
      height = Math.max(-0.55, -0.025 * (maxEdge - 255));
    }
  }

  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const dx = x - r.x;
    const dz = z - r.z;
    // Transform into ramp local space (ramp climbs toward local -Z when yaw = 0)
    const cos = Math.cos(-r.yaw);
    const sin = Math.sin(-r.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    const halfW = r.width * 0.5;
    const halfL = r.length * 0.5;
    if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfL) {
      // t = 0 at entry (+halfL), t = 1 at launch lip (-halfL)
      const t = (halfL - localZ) / r.length;
      const rampY = t * r.height;
      if (rampY > height) {
        height = rampY;
        onRamp = true;
        // Ramp gradient in world space
        const slopeMag = r.height / r.length;
        // Local climb direction is (0, -1), rotated by r.yaw -> (-sin(yaw), -cos(yaw))
        slopeX = -Math.sin(r.yaw) * slopeMag;
        slopeZ = -Math.cos(r.yaw) * slopeMag;
      }
    }
  }

  return { height, slopeX, slopeZ, onRamp };
}
