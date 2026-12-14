import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ProceduralTextureSet } from './textures';
import type { NitroCanisterDef, RampDef, StuntRingDef, WorldChunk } from './types';
import { getActiveChunkKeys } from './worldData';

const MAX_TOWERS = 160;
const MAX_MIDRISES = 160;
const MAX_CAPS = 180;
const MAX_PALMS = 220;
const MAX_CYPRESS = 140;
const MAX_LAMPS = 260;
const MAX_BOLLARDS = 120;
const MAX_ROCKS = 100;

export interface ChunkedWorldRenderer {
  group: THREE.Group;
  updateActiveChunks: (x: number, z: number, force?: boolean) => void;
  updateDynamicProps: (
    timeSec: number,
    rings: StuntRingDef[],
    canisters: NitroCanisterDef[],
  ) => void;
  dispose: () => void;
}

export function createChunkedWorldRenderer(
  chunks: Map<string, WorldChunk>,
  ramps: RampDef[],
  rings: StuntRingDef[],
  canisters: NitroCanisterDef[],
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): ChunkedWorldRenderer {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Instanced Modular Buildings (Towers, Midrises, Rooftop Caps/Podiums)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  // Shift unit box pivot to bottom-center (y in [0, 1])
  unitBox.translate(0, 0.5, 0);
  geometries.push(unitBox);

  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.towerFacadeMap,
    emissiveMap: textures.towerEmissiveMap,
    emissive: new THREE.Color(0xffdfa8),
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.65,
  });

  const midriseMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.midriseFacadeMap,
    roughness: 0.78,
    metalness: 0.08,
  });

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.65,
    metalness: 0.35,
  });

  const towerMesh = new THREE.InstancedMesh(unitBox, towerMat, MAX_TOWERS);
  const midriseMesh = new THREE.InstancedMesh(unitBox, midriseMat, MAX_MIDRISES);
  const capMesh = new THREE.InstancedMesh(unitBox, capMat, MAX_CAPS);
  towerMesh.castShadow = !isSoftwareGl;
  towerMesh.receiveShadow = true;
  midriseMesh.castShadow = !isSoftwareGl;
  midriseMesh.receiveShadow = true;
  capMesh.castShadow = !isSoftwareGl;
  capMesh.receiveShadow = true;
  group.add(towerMesh, midriseMesh, capMesh);
  materials.push(towerMat, midriseMat, capMat);

  // 2. Instanced Foliage: Composite Palm Trees (Trunk + 6-Frond Crown) & Cypress Trees
  const palmTrunkGeo = new THREE.CylinderGeometry(0.15, 0.34, 6.6, 7);
  palmTrunkGeo.translate(0, 3.3, 0);

  const frondParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 6; f++) {
    const blade = new THREE.ConeGeometry(0.65, 3.4, 4);
    blade.scale(1.0, 1.0, 0.16);
    blade.translate(0, 1.7, 0);
    blade.rotateX(1.12); // droop outward and downward like a real palm frond
    blade.rotateY((f / 6) * Math.PI * 2);
    blade.translate(0, 6.45, 0);
    frondParts.push(blade);
  }
  const palmCrownGeo = mergeGeometries(frondParts, false);
  frondParts.forEach((g) => g.dispose());

  const cypressTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 2.2, 6);
  cypressTrunkGeo.translate(0, 1.1, 0);
  const cypressCanopyGeo = new THREE.ConeGeometry(1.55, 5.4, 7);
  cypressCanopyGeo.translate(0, 4.4, 0);

  geometries.push(palmTrunkGeo, palmCrownGeo, cypressTrunkGeo, cypressCanopyGeo);

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x6b5344,
    roughness: 0.9,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });
  materials.push(barkMat, foliageMat);

  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, barkMat, MAX_PALMS);
  const palmCrownInst = new THREE.InstancedMesh(palmCrownGeo, foliageMat, MAX_PALMS);
  const cypressTrunkInst = new THREE.InstancedMesh(cypressTrunkGeo, barkMat, MAX_CYPRESS);
  const cypressCanopyInst = new THREE.InstancedMesh(cypressCanopyGeo, foliageMat, MAX_CYPRESS);

  palmTrunkInst.castShadow = !isSoftwareGl;
  palmCrownInst.castShadow = !isSoftwareGl;
  cypressCanopyInst.castShadow = !isSoftwareGl;
  group.add(palmTrunkInst, palmCrownInst, cypressTrunkInst, cypressCanopyInst);

  // 3. Instanced Street Props (Streetlamp Poles, Emissive Heads, Bollards, Coastal Rocks)
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.13, 5.8, 6);
  lampPoleGeo.translate(0, 2.9, 0);
  const lampHeadGeo = new THREE.BoxGeometry(0.95, 0.18, 0.34);
  lampHeadGeo.translate(0.38, 5.8, 0);
  const bollardGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.9, 8);
  bollardGeo.translate(0, 0.45, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  rockGeo.scale(1.2, 0.65, 1.0);
  rockGeo.translate(0, 0.35, 0);
  geometries.push(lampPoleGeo, lampHeadGeo, bollardGeo, rockGeo);

  const metalPoleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.75,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd166,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.45,
    metalness: 0.25,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7c756c,
    roughness: 0.92,
    metalness: 0.04,
  });
  materials.push(metalPoleMat, lampGlowMat, bollardMat, rockMat);

  const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, metalPoleMat, MAX_LAMPS);
  const lampHeadInst = new THREE.InstancedMesh(lampHeadGeo, lampGlowMat, MAX_LAMPS);
  const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, MAX_BOLLARDS);
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, MAX_ROCKS);
  group.add(lampPoleInst, lampHeadInst, bollardInst, rockInst);

  // 4. Stunt Ramps (wedge extruded geometry with hazard chevron texture)
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rampChevronMap,
    roughness: 0.55,
    metalness: 0.25,
  });
  const rampSideMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.45,
    metalness: 0.35,
  });
  materials.push(rampMat, rampSideMat);

  for (const r of ramps) {
    // Build triangular wedge in local space: entry at +length/2 (y=0), lip at -length/2 (y=height)
    const shape = new THREE.Shape();
    const hl = r.length * 0.5;
    shape.moveTo(-hl, 0);
    shape.lineTo(hl, 0);
    shape.lineTo(-hl, r.height);
    shape.closePath();

    const wedgeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: r.width,
      bevelEnabled: false,
    });
    wedgeGeo.translate(0, 0, -r.width * 0.5);
    // Rotate -90deg around Y so -hl (height) aligns with -Z (launch lip) and +hl (0) aligns with +Z (entry)!
    wedgeGeo.rotateY(-Math.PI / 2);
    geometries.push(wedgeGeo);

    const rampMesh = new THREE.Mesh(wedgeGeo, rampSideMat);
    rampMesh.position.set(r.x, 0, r.z);
    rampMesh.rotation.y = r.yaw;
    rampMesh.castShadow = !isSoftwareGl;
    rampMesh.receiveShadow = true;
    group.add(rampMesh);

    // Top textured deck slab flush along the sloped top surface
    const slopeLen = Math.hypot(r.length, r.height);
    const slopeAngle = Math.atan2(r.height, r.length);
    const deckGeo = new THREE.PlaneGeometry(r.width - 0.25, slopeLen);
    geometries.push(deckGeo);
    const deck = new THREE.Mesh(deckGeo, rampMat);
    deck.rotation.x = -Math.PI / 2 + slopeAngle;
    deck.position.set(0, r.height * 0.5 + 0.04, 0);
    const rampHolder = new THREE.Group();
    rampHolder.position.set(r.x, 0, r.z);
    rampHolder.rotation.y = r.yaw;
    rampHolder.add(deck);
    group.add(rampHolder);
  }

  // 5. F1 Grand Prix Start/Finish Gantry & Checkered Line (at z = 22 on Central Boulevard)
  const gantryPillarGeo = new THREE.BoxGeometry(0.6, 8.2, 0.6);
  gantryPillarGeo.translate(0, 4.1, 0);
  const gantryBridgeGeo = new THREE.BoxGeometry(21.2, 1.5, 1.2);
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.7,
  });
  const gantryRedBannerGeo = new THREE.BoxGeometry(20.6, 0.45, 1.26);
  const gantryRedMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const startLightGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 12);
  startLightGeo.rotateX(Math.PI / 2);
  const startLightMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.0,
  });
  const checkerStripGeo = new THREE.PlaneGeometry(18, 3.2);
  checkerStripGeo.rotateX(-Math.PI / 2);
  const checkerStripMat = new THREE.MeshStandardMaterial({
    map: textures.checkeredGridMap,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  geometries.push(gantryPillarGeo, gantryBridgeGeo, gantryRedBannerGeo, startLightGeo, checkerStripGeo);
  materials.push(gantryMat, gantryRedMat, startLightMat, checkerStripMat);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(0, 0, 22);
  for (const sx of [-10.2, 10.2]) {
    const pillar = new THREE.Mesh(gantryPillarGeo, gantryMat);
    pillar.position.set(sx, 0, 0);
    pillar.castShadow = !isSoftwareGl;
    gantryGroup.add(pillar);
  }
  const bridge = new THREE.Mesh(gantryBridgeGeo, gantryMat);
  bridge.position.set(0, 7.6, 0);
  gantryGroup.add(bridge);
  const banner = new THREE.Mesh(gantryRedBannerGeo, gantryRedMat);
  banner.position.set(0, 8.15, 0);
  gantryGroup.add(banner);
  for (let l = -2; l <= 2; l++) {
    const light = new THREE.Mesh(startLightGeo, startLightMat);
    light.position.set(l * 1.4, 7.45, 0.65);
    gantryGroup.add(light);
  }
  const checkerStrip = new THREE.Mesh(checkerStripGeo, checkerStripMat);
  checkerStrip.position.set(0, 0.025, 0);
  gantryGroup.add(checkerStrip);
  group.add(gantryGroup);

  // Instanced FIA Red-White Apex Kerbs along major intersection corners
  const kerbGeo = new THREE.BoxGeometry(10, 0.12, 1.15);
  kerbGeo.translate(0, 0.06, 0);
  const kerbMat = new THREE.MeshStandardMaterial({
    map: textures.kerbMap,
    roughness: 0.65,
  });
  geometries.push(kerbGeo);
  materials.push(kerbMat);

  const kerbCoords: [number, number, number][] = [];
  for (const ix of [-100, 0, 100]) {
    for (const iz of [-100, 0, 100]) {
      kerbCoords.push([ix - 9.8, iz + 14, Math.PI / 2]);
      kerbCoords.push([ix + 9.8, iz - 14, Math.PI / 2]);
      kerbCoords.push([ix + 14, iz + 9.8, 0]);
      kerbCoords.push([ix - 14, iz - 9.8, 0]);
    }
  }
  const kerbInst = new THREE.InstancedMesh(kerbGeo, kerbMat, kerbCoords.length);
  const _kDummy = new THREE.Object3D();
  kerbCoords.forEach(([kx, kz, kyaw], idx) => {
    _kDummy.position.set(kx, 0, kz);
    _kDummy.rotation.set(0, kyaw, 0);
    _kDummy.updateMatrix();
    kerbInst.setMatrixAt(idx, _kDummy.matrix);
  });
  kerbInst.instanceMatrix.needsUpdate = true;
  kerbInst.computeBoundingSphere();
  group.add(kerbInst);

  // 6. Stunt Rings & Nitro Canisters (dynamic visual groups)
  const ringGeo = new THREE.TorusGeometry(1, 0.085, 12, 32);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.7,
  });
  const ringCollectedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.45,
    roughness: 0.3,
  });
  geometries.push(ringGeo);
  materials.push(ringMat, ringCollectedMat);

  const ringMeshes: THREE.Mesh[] = rings.map((ring) => {
    const m = new THREE.Mesh(ringGeo, ringMat);
    m.position.set(ring.x, ring.y, ring.z);
    m.rotation.y = ring.yaw;
    m.scale.setScalar(ring.radius);
    group.add(m);
    return m;
  });

  const canisterGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.3, 12);
  const canisterCapGeo = new THREE.ConeGeometry(0.42, 0.35, 12);
  canisterCapGeo.translate(0, 0.82, 0);
  const canisterMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    metalness: 0.6,
  });
  geometries.push(canisterGeo, canisterCapGeo);
  materials.push(canisterMat);

  const canisterGroups: THREE.Group[] = canisters.map((c) => {
    const cg = new THREE.Group();
    const body = new THREE.Mesh(canisterGeo, canisterMat);
    const cap = new THREE.Mesh(canisterCapGeo, canisterMat);
    cg.add(body, cap);
    cg.position.set(c.x, c.y, c.z);
    cg.rotation.z = 0.25;
    group.add(cg);
    return cg;
  });

  // Reusable scratch objects (zero-GC during chunk rebuild)
  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();
  let lastCenterKey = '';

  function updateActiveChunks(x: number, z: number, force = false) {
    const activeKeys = getActiveChunkKeys(x, z, 2); // 5x5 chunk streaming window (500m x 500m)
    const signature = activeKeys.join('|');
    if (!force && signature === lastCenterKey) return;
    lastCenterKey = signature;

    let towerCount = 0;
    let midCount = 0;
    let capCount = 0;
    let palmCount = 0;
    let cypressCount = 0;
    let lampCount = 0;
    let bollardCount = 0;
    let rockCount = 0;

    for (let k = 0; k < activeKeys.length; k++) {
      const chunk = chunks.get(activeKeys[k]);
      if (!chunk) continue;

      for (let i = 0; i < chunk.buildings.length; i++) {
        const b = chunk.buildings[i];
        if (b.style === 0 && towerCount < MAX_TOWERS) {
          _dummy.position.set(b.x, 0, b.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(b.width, b.height, b.depth);
          _dummy.updateMatrix();
          towerMesh.setMatrixAt(towerCount, _dummy.matrix);
          towerMesh.setColorAt(towerCount, _color.setHex(b.colorHex));
          towerCount++;
        } else if (midCount < MAX_MIDRISES) {
          _dummy.position.set(b.x, 0, b.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(b.width, b.height, b.depth);
          _dummy.updateMatrix();
          midriseMesh.setMatrixAt(midCount, _dummy.matrix);
          midriseMesh.setColorAt(midCount, _color.setHex(b.colorHex));
          midCount++;
        }

        if (b.hasCap && capCount < MAX_CAPS) {
          _dummy.position.set(b.x, b.height, b.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(b.width * 0.62, 2.8, b.depth * 0.62);
          _dummy.updateMatrix();
          capMesh.setMatrixAt(capCount, _dummy.matrix);
          capMesh.setColorAt(capCount, _color.setHex(0x273445));
          capCount++;
        }
        if (b.hasPodium && capCount < MAX_CAPS) {
          _dummy.position.set(b.x, 0, b.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(b.width + 1.8, 3.2, b.depth + 1.8);
          _dummy.updateMatrix();
          capMesh.setMatrixAt(capCount, _dummy.matrix);
          capMesh.setColorAt(capCount, _color.setHex(0x3b4757));
          capCount++;
        }
      }

      for (let i = 0; i < chunk.trees.length; i++) {
        const t = chunk.trees[i];
        _dummy.position.set(t.x, 0, t.z);
        _dummy.rotation.set(0, t.rotation, 0);
        _dummy.scale.setScalar(t.scale);
        _dummy.updateMatrix();

        if (t.kind === 'palm' && palmCount < MAX_PALMS) {
          palmTrunkInst.setMatrixAt(palmCount, _dummy.matrix);
          palmCrownInst.setMatrixAt(palmCount, _dummy.matrix);
          palmCrownInst.setColorAt(palmCount, _color.setHex(t.tintHex));
          palmCount++;
        } else if (t.kind === 'cypress' && cypressCount < MAX_CYPRESS) {
          cypressTrunkInst.setMatrixAt(cypressCount, _dummy.matrix);
          cypressCanopyInst.setMatrixAt(cypressCount, _dummy.matrix);
          cypressCanopyInst.setColorAt(cypressCount, _color.setHex(t.tintHex));
          cypressCount++;
        }
      }

      for (let i = 0; i < chunk.props.length; i++) {
        const p = chunk.props[i];
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, p.rotation, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();

        if (p.kind === 'lamp' && lampCount < MAX_LAMPS) {
          lampPoleInst.setMatrixAt(lampCount, _dummy.matrix);
          lampHeadInst.setMatrixAt(lampCount, _dummy.matrix);
          lampCount++;
        } else if (p.kind === 'bollard' && bollardCount < MAX_BOLLARDS) {
          bollardInst.setMatrixAt(bollardCount, _dummy.matrix);
          bollardCount++;
        } else if (p.kind === 'rock' && rockCount < MAX_ROCKS) {
          rockInst.setMatrixAt(rockCount, _dummy.matrix);
          rockCount++;
        }
      }
    }

    const finalize = (inst: THREE.InstancedMesh, count: number, hasColor = false) => {
      inst.count = count;
      inst.instanceMatrix.needsUpdate = true;
      if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    };

    finalize(towerMesh, towerCount, true);
    finalize(midriseMesh, midCount, true);
    finalize(capMesh, capCount, true);
    finalize(palmTrunkInst, palmCount, false);
    finalize(palmCrownInst, palmCount, true);
    finalize(cypressTrunkInst, cypressCount, false);
    finalize(cypressCanopyInst, cypressCount, true);
    finalize(lampPoleInst, lampCount, false);
    finalize(lampHeadInst, lampCount, false);
    finalize(bollardInst, bollardCount, false);
    finalize(rockInst, rockCount, false);
  }

  function updateDynamicProps(
    timeSec: number,
    ringDefs: StuntRingDef[],
    canisterDefs: NitroCanisterDef[],
  ) {
    for (let i = 0; i < ringDefs.length; i++) {
      const r = ringDefs[i];
      const m = ringMeshes[i];
      m.rotation.z = timeSec * 1.1 + i * 0.4;
      m.position.y = r.y + Math.sin(timeSec * 2 + i) * 0.25;
      m.material = r.cooldown > 0 ? ringCollectedMat : ringMat;
    }

    for (let i = 0; i < canisterDefs.length; i++) {
      const c = canisterDefs[i];
      const cg = canisterGroups[i];
      cg.visible = c.cooldown <= 0;
      if (cg.visible) {
        cg.rotation.y = timeSec * 2.2 + i;
        cg.position.y = c.y + Math.sin(timeSec * 3 + i) * 0.18;
      }
    }
  }

  return {
    group,
    updateActiveChunks,
    updateDynamicProps,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
