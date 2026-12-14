import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  sizeStart: number;
  sizeEnd: number;
  colorStart: number;
  colorEnd: number;
}

const POOL_SIZE = 280;
const SKID_POOL_SIZE = 160;

export interface VfxSystem {
  group: THREE.Group;
  emitFlame: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
  emitSmoke: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
  emitBurst: (x: number, y: number, z: number, colorHex: number, count: number, speed: number) => void;
  emitSkidmark: (x: number, y: number, z: number, yaw: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

export function createVfxSystem(): VfxSystem {
  const group = new THREE.Group();

  const particleGeo = new THREE.IcosahedronGeometry(0.32, 1);
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const instancedParticles = new THREE.InstancedMesh(particleGeo, particleMat, POOL_SIZE);
  instancedParticles.frustumCulled = false;
  instancedParticles.count = 0;
  group.add(instancedParticles);

  const skidGeo = new THREE.PlaneGeometry(0.34, 1.35);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x0f1216,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const instancedSkids = new THREE.InstancedMesh(skidGeo, skidMat, SKID_POOL_SIZE);
  instancedSkids.frustumCulled = false;
  instancedSkids.count = 0;
  group.add(instancedSkids);

  const pool: ParticleSlot[] = Array.from({ length: POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    sizeStart: 1,
    sizeEnd: 0.1,
    colorStart: 0xffffff,
    colorEnd: 0xffffff,
  }));

  let cursor = 0;
  let skidCursor = 0;
  let activeSkidCount = 0;

  const _dummy = new THREE.Object3D();
  const _colA = new THREE.Color();
  const _colB = new THREE.Color();

  function spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    sizeStart: number,
    sizeEnd: number,
    colorStart: number,
    colorEnd: number,
  ) {
    const slot = pool[cursor];
    cursor = (cursor + 1) % POOL_SIZE;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.sizeStart = sizeStart;
    slot.sizeEnd = sizeEnd;
    slot.colorStart = colorStart;
    slot.colorEnd = colorEnd;
  }

  return {
    group,
    emitFlame: (x, y, z, vx, vy, vz) => {
      spawn(
        x + (Math.random() - 0.5) * 0.16,
        y + (Math.random() - 0.5) * 0.12,
        z + (Math.random() - 0.5) * 0.16,
        vx + (Math.random() - 0.5) * 2.5,
        vy + (Math.random() - 0.5) * 1.4,
        vz + (Math.random() - 0.5) * 2.5,
        0.24 + Math.random() * 0.12,
        0.75,
        0.12,
        0x38bdf8,
        0xf97316,
      );
    },
    emitSmoke: (x, y, z, vx, vy, vz) => {
      spawn(
        x + (Math.random() - 0.5) * 0.28,
        y + 0.12,
        z + (Math.random() - 0.5) * 0.28,
        vx * 0.2 + (Math.random() - 0.5) * 1.6,
        vy + 0.8 + Math.random() * 0.9,
        vz * 0.2 + (Math.random() - 0.5) * 1.6,
        0.45 + Math.random() * 0.25,
        0.65,
        1.75,
        0xcbd5e1,
        0x64748b,
      );
    },
    emitBurst: (x, y, z, colorHex, count, speed) => {
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.7;
        const spd = speed * (0.45 + Math.random() * 0.7);
        spawn(
          x,
          y,
          z,
          Math.cos(theta) * Math.sin(phi) * spd,
          Math.cos(phi) * spd + 2.5,
          Math.sin(theta) * Math.sin(phi) * spd,
          0.45 + Math.random() * 0.28,
          0.7,
          0.08,
          colorHex,
          0xfef08a,
        );
      }
    },
    emitSkidmark: (x, y, z, yaw) => {
      _dummy.position.set(x, y + 0.025, z);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      instancedSkids.setMatrixAt(skidCursor, _dummy.matrix);
      skidCursor = (skidCursor + 1) % SKID_POOL_SIZE;
      activeSkidCount = Math.min(SKID_POOL_SIZE, activeSkidCount + 1);
      instancedSkids.count = activeSkidCount;
      instancedSkids.instanceMatrix.needsUpdate = true;
    },
    update: (dt: number) => {
      let renderCount = 0;
      for (let i = 0; i < POOL_SIZE; i++) {
        const p = pool[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= Math.exp(-3.2 * dt);
        p.vz *= Math.exp(-3.2 * dt);

        const t = p.life / p.maxLife;
        const size = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(size);
        _dummy.updateMatrix();
        instancedParticles.setMatrixAt(renderCount, _dummy.matrix);

        _colA.setHex(p.colorStart);
        _colB.setHex(p.colorEnd);
        _colA.lerp(_colB, t);
        instancedParticles.setColorAt(renderCount, _colA);
        renderCount++;
      }
      instancedParticles.count = renderCount;
      if (renderCount > 0) {
        instancedParticles.instanceMatrix.needsUpdate = true;
        if (instancedParticles.instanceColor) instancedParticles.instanceColor.needsUpdate = true;
      }
    },
    dispose: () => {
      particleGeo.dispose();
      particleMat.dispose();
      skidGeo.dispose();
      skidMat.dispose();
    },
  };
}
