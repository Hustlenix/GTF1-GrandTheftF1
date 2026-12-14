import * as THREE from 'three';
import { createRocketCarRig, type RocketCarRig } from './carMesh';
import type { NitroCanisterDef, RampDef, StuntRingDef } from './types';
import { createVfxSystem, type VfxSystem } from './vfx';

export interface CitySceneBundle {
  scene: THREE.Scene;
  worldRoot: THREE.Group;
  carRig: RocketCarRig;
  vfx: VfxSystem;
  syncCourse: (
    ramps: RampDef[],
    rings: StuntRingDef[],
    canisters: NitroCanisterDef[],
    routeXZ?: Array<{ x: number; z: number }>,
  ) => void;
  updateDynamicProps: (
    elapsed: number,
    rings: StuntRingDef[],
    canisters: NitroCanisterDef[],
  ) => void;
  setCarScale: (scale: number) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(6, 10, 20, 0.85)');
  grad.addColorStop(0.55, 'rgba(6, 10, 20, 0.42)');
  grad.addColorStop(1, 'rgba(6, 10, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCitySceneBundle(enuAligned: boolean): CitySceneBundle {
  const scene = new THREE.Scene();

  // Warm sunlight + cool sky fill for crisp F1 livery contrast in both Vector 3D and Satellite views
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.35);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  if (enuAligned) {
    // In ENU (Z-up), sun shines from South-West above
    sunLight.position.set(-45, -60, 120);
  } else {
    sunLight.position.set(-45, 120, 60);
  }
  scene.add(sunLight);

  const worldRoot = new THREE.Group();
  if (enuAligned) {
    // Rotate Three.js Y-up (X=East, Y=Up, -Z=North) -> Google Maps ENU (X=East, Y=North, Z=Up)
    worldRoot.rotation.x = Math.PI / 2;
  }
  scene.add(worldRoot);

  const contactTex = createContactShadowTexture();
  const carRig = createRocketCarRig(contactTex);
  carRig.root.scale.setScalar(1.35);
  worldRoot.add(carRig.root);

  const vfx = createVfxSystem();
  worldRoot.add(vfx.group);

  const courseGroup = new THREE.Group();
  worldRoot.add(courseGroup);

  // Shared materials & reusable base geometries for course props
  const rampDeckMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const rampRailMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.25,
    roughness: 0.22,
    metalness: 0.6,
  });
  const ringBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const nitroMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
    roughness: 0.18,
    metalness: 0.5,
  });
  const routeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.1,
    transparent: true,
    opacity: 0.88,
    roughness: 0.25,
  });

  const ringGeo = new THREE.TorusGeometry(5.2, 0.38, 12, 32);
  const beaconGeo = new THREE.CylinderGeometry(0.18, 0.45, 22, 10);
  const nitroGeo = new THREE.CapsuleGeometry(0.62, 1.05, 8, 14);
  const nitroHaloGeo = new THREE.TorusGeometry(1.1, 0.08, 8, 20);
  nitroHaloGeo.rotateX(Math.PI / 2);

  let ringMeshes: THREE.Group[] = [];
  let nitroMeshes: THREE.Group[] = [];
  const disposableCourseGeos: THREE.BufferGeometry[] = [];

  function clearCourseMeshes() {
    while (courseGroup.children.length > 0) {
      courseGroup.remove(courseGroup.children[0]);
    }
    disposableCourseGeos.forEach((g) => g.dispose());
    disposableCourseGeos.length = 0;
    ringMeshes = [];
    nitroMeshes = [];
  }

  function syncCourse(
    ramps: RampDef[],
    rings: StuntRingDef[],
    canisters: NitroCanisterDef[],
    routeXZ?: Array<{ x: number; z: number }>,
  ) {
    clearCourseMeshes();

    // 1. Ramps (aligned cleanly so entry lip sits at +halfL and launch lip at -halfL)
    for (const r of ramps) {
      const halfL = r.length * 0.5;
      const shape = new THREE.Shape();
      shape.moveTo(-halfL, 0);
      shape.lineTo(halfL, 0);
      shape.lineTo(halfL, r.height);
      shape.closePath();

      const rampGeo = new THREE.ExtrudeGeometry(shape, {
        depth: r.width,
        bevelEnabled: false,
      });
      rampGeo.translate(0, 0, -r.width * 0.5);
      rampGeo.rotateY(-Math.PI / 2);
      disposableCourseGeos.push(rampGeo);

      const rampHolder = new THREE.Group();
      rampHolder.position.set(r.x, 0.04, r.z);
      rampHolder.rotation.y = r.yaw;

      const mesh = new THREE.Mesh(rampGeo, rampDeckMat);
      rampHolder.add(mesh);

      const railGeo = new THREE.BoxGeometry(0.42, 0.28, r.length * 1.02);
      disposableCourseGeos.push(railGeo);
      const slopeAngle = Math.atan2(r.height, r.length);
      for (const sx of [-r.width * 0.5 + 0.25, r.width * 0.5 - 0.25]) {
        const rail = new THREE.Mesh(railGeo, rampRailMat);
        rail.position.set(sx, r.height * 0.5 + 0.14, 0);
        rail.rotation.x = slopeAngle;
        rampHolder.add(rail);
      }

      courseGroup.add(rampHolder);
    }

    // 2. Stunt Rings + Sky Beacons
    for (const ring of rings) {
      const holder = new THREE.Group();
      holder.position.set(ring.x, ring.y, ring.z);
      holder.rotation.y = ring.yaw;

      const torus = new THREE.Mesh(ringGeo, ringMat);
      const scaleFactor = ring.radius / 5.2;
      torus.scale.setScalar(scaleFactor);
      holder.add(torus);

      const beacon = new THREE.Mesh(beaconGeo, ringBeaconMat);
      beacon.position.y = 11 - ring.y;
      holder.add(beacon);

      courseGroup.add(holder);
      ringMeshes.push(holder);
    }

    // 3. Nitro Canisters
    for (const can of canisters) {
      const holder = new THREE.Group();
      holder.position.set(can.x, can.y, can.z);
      const cap = new THREE.Mesh(nitroGeo, nitroMat);
      const halo = new THREE.Mesh(nitroHaloGeo, nitroMat);
      halo.position.y = -0.6;
      holder.add(cap);
      holder.add(halo);
      courseGroup.add(holder);
      nitroMeshes.push(holder);
    }

    // 4. Optional Live Routes API Grand Prix Racing Ribbon
    if (routeXZ && routeXZ.length >= 2) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < routeXZ.length; i++) {
        const p = routeXZ[i];
        if (i === 0 || Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) > 6) {
          pts.push(new THREE.Vector3(p.x, 0.35, p.z));
        }
      }
      if (pts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, Math.min(240, pts.length * 4), 0.75, 6, false);
        disposableCourseGeos.push(tubeGeo);
        const ribbon = new THREE.Mesh(tubeGeo, routeMat);
        courseGroup.add(ribbon);
      }
    }
  }

  function updateDynamicProps(
    elapsed: number,
    rings: StuntRingDef[],
    canisters: NitroCanisterDef[],
  ) {
    for (let i = 0; i < ringMeshes.length && i < rings.length; i++) {
      const r = rings[i];
      const m = ringMeshes[i];
      m.visible = r.cooldown <= 0;
      if (m.visible) {
        m.children[0].rotation.z = elapsed * 1.4 + i * 0.5;
      }
    }
    for (let i = 0; i < nitroMeshes.length && i < canisters.length; i++) {
      const c = canisters[i];
      const m = nitroMeshes[i];
      m.visible = c.cooldown <= 0;
      if (m.visible) {
        m.position.y = c.y + Math.sin(elapsed * 3.2 + i) * 0.32;
        m.rotation.y = elapsed * 2.1 + i;
      }
    }
  }

  return {
    scene,
    worldRoot,
    carRig,
    vfx,
    syncCourse,
    updateDynamicProps,
    setCarScale: (scale: number) => {
      carRig.root.scale.setScalar(scale);
    },
    dispose: () => {
      clearCourseMeshes();
      carRig.dispose();
      vfx.dispose();
      contactTex.dispose();
      ringGeo.dispose();
      beaconGeo.dispose();
      nitroGeo.dispose();
      nitroHaloGeo.dispose();
      rampDeckMat.dispose();
      rampRailMat.dispose();
      ringMat.dispose();
      ringBeaconMat.dispose();
      nitroMat.dispose();
      routeMat.dispose();
    },
  };
}
