import * as THREE from 'three';
import type { CarState } from './types';

export interface RocketCarRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheelKnuckles: [THREE.Group, THREE.Group]; // front-left, front-right
  wheels: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]; // FL, FR, RL, RR
  flameCones: [THREE.Mesh, THREE.Mesh];
  thrusterCores: [THREE.Mesh, THREE.Mesh];
  taillightMat: THREE.MeshStandardMaterial;
  boostLight: THREE.PointLight;
  updateVisuals: (car: CarState, isBraking: boolean, timeSec: number) => void;
  dispose: () => void;
}

export function createRocketCarRig(contactShadowMap: THREE.Texture): RocketCarRig {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Soft Ground Contact Shadow
  const shadowGeo = new THREE.PlaneGeometry(2.9, 5.8);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.03;
  root.add(shadowMesh);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  // Materials: F1 scarlet-crimson racing livery, exposed carbon weave, titanium, slick rubber
  const liveryMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    metalness: 0.55,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.25,
    roughness: 0.28,
    clearcoat: 0.8,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    metalness: 0.25,
    roughness: 0.78,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xa3adb8,
    metalness: 0.92,
    roughness: 0.2,
  });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    metalness: 0.4,
    roughness: 0.15,
    clearcoat: 1.0,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d16,
    metalness: 0.8,
    roughness: 0.08,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    metalness: 0.04,
    roughness: 0.88,
  });
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.45,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x222730,
    metalness: 0.85,
    roughness: 0.25,
  });
  const wheelNutMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.8,
    roughness: 0.25,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
  });

  materials.push(
    liveryMat,
    accentMat,
    carbonMat,
    titaniumMat,
    helmetMat,
    visorMat,
    tireMat,
    tireRingMat,
    rimMat,
    wheelNutMat,
    taillightMat,
    flameMat,
    coreMat,
  );

  // 2. Central F1 Monocoque Tub & Tapered Nose Cone (-Z is front)
  const monocoqueShape = new THREE.Shape();
  monocoqueShape.moveTo(-2.55, 0.22); // low nose tip
  monocoqueShape.lineTo(-2.55, 0.34);
  monocoqueShape.lineTo(-1.35, 0.58); // nose bridge
  monocoqueShape.lineTo(-0.45, 0.68); // cockpit front bulkhead
  monocoqueShape.lineTo(0.45, 0.96); // tall airbox intake
  monocoqueShape.lineTo(1.75, 0.82); // engine cover slope
  monocoqueShape.lineTo(2.25, 0.56); // coke-bottle tail
  monocoqueShape.lineTo(2.25, 0.24);
  monocoqueShape.lineTo(-2.2, 0.22);
  monocoqueShape.closePath();

  const monoGeo = new THREE.ExtrudeGeometry(monocoqueShape, {
    depth: 0.56,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  monoGeo.center();
  monoGeo.rotateY(Math.PI / 2);
  const monoMesh = new THREE.Mesh(monoGeo, liveryMat);
  monoMesh.position.set(0, 0.56, -0.05);
  monoMesh.castShadow = true;
  monoMesh.receiveShadow = true;
  chassisGroup.add(monoMesh);
  geometries.push(monoGeo);

  // 3. Sculpted F1 Sidepods + Cooling Intakes + Carbon Floor Plank
  const floorGeo = new THREE.BoxGeometry(1.62, 0.05, 3.65);
  const floorMesh = new THREE.Mesh(floorGeo, carbonMat);
  floorMesh.position.set(0, 0.2, 0.22);
  floorMesh.castShadow = true;
  chassisGroup.add(floorMesh);
  geometries.push(floorGeo);

  const sidepodGeo = new THREE.BoxGeometry(0.46, 0.38, 1.85);
  const intakeGeo = new THREE.BoxGeometry(0.4, 0.26, 0.08);
  for (const sx of [-0.54, 0.54]) {
    const pod = new THREE.Mesh(sidepodGeo, liveryMat);
    pod.position.set(sx, 0.42, 0.48);
    pod.castShadow = true;
    chassisGroup.add(pod);

    const intake = new THREE.Mesh(intakeGeo, carbonMat);
    intake.position.set(sx, 0.44, -0.44);
    chassisGroup.add(intake);
  }
  geometries.push(sidepodGeo, intakeGeo);

  // White nose & sharkfin racing accent stripes
  const sharkfinGeo = new THREE.BoxGeometry(0.05, 0.34, 1.1);
  const sharkfin = new THREE.Mesh(sharkfinGeo, accentMat);
  sharkfin.position.set(0, 0.96, 1.12);
  chassisGroup.add(sharkfin);
  geometries.push(sharkfinGeo);

  // 4. F1 Multi-Element Front Wing + Endplates
  const frontWingMainGeo = new THREE.BoxGeometry(2.14, 0.06, 0.48);
  const frontWingMain = new THREE.Mesh(frontWingMainGeo, carbonMat);
  frontWingMain.position.set(0, 0.21, -2.42);
  frontWingMain.castShadow = true;
  chassisGroup.add(frontWingMain);

  const frontFlapGeo = new THREE.BoxGeometry(2.06, 0.05, 0.22);
  const frontFlap = new THREE.Mesh(frontFlapGeo, liveryMat);
  frontFlap.position.set(0, 0.28, -2.28);
  frontFlap.rotation.x = 0.22;
  chassisGroup.add(frontFlap);

  const endplateGeo = new THREE.BoxGeometry(0.05, 0.26, 0.56);
  for (const sx of [-1.07, 1.07]) {
    const ep = new THREE.Mesh(endplateGeo, accentMat);
    ep.position.set(sx, 0.29, -2.42);
    chassisGroup.add(ep);
  }
  geometries.push(frontWingMainGeo, frontFlapGeo, endplateGeo);

  // 5. Driver Helmet, Cockpit Rim & F1 Halo Safety Bar
  const cockpitGeo = new THREE.BoxGeometry(0.54, 0.16, 0.95);
  const cockpitWell = new THREE.Mesh(cockpitGeo, carbonMat);
  cockpitWell.position.set(0, 0.69, -0.15);
  chassisGroup.add(cockpitWell);

  const helmetGeo = new THREE.SphereGeometry(0.18, 16, 14);
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.83, -0.05);
  chassisGroup.add(helmet);

  const visorGeo = new THREE.BoxGeometry(0.28, 0.09, 0.16);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.84, -0.17);
  chassisGroup.add(visor);

  const haloPillarGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.34, 8);
  const haloPillar = new THREE.Mesh(haloPillarGeo, carbonMat);
  haloPillar.position.set(0, 0.83, -0.48);
  haloPillar.rotation.x = -0.58;
  chassisGroup.add(haloPillar);

  const haloLoopGeo = new THREE.TorusGeometry(0.27, 0.03, 8, 18, Math.PI * 1.25);
  haloLoopGeo.rotateX(Math.PI / 2);
  haloLoopGeo.rotateZ(-Math.PI * 0.125);
  const haloLoop = new THREE.Mesh(haloLoopGeo, carbonMat);
  haloLoop.position.set(0, 0.95, -0.15);
  chassisGroup.add(haloLoop);
  geometries.push(cockpitGeo, helmetGeo, visorGeo, haloPillarGeo, haloLoopGeo);

  // 6. High-Downforce F1 Rear Wing + DRS Flap + Endplates + Central ERS Rain Light
  const rearWingMainGeo = new THREE.BoxGeometry(1.76, 0.06, 0.36);
  const rearWingMain = new THREE.Mesh(rearWingMainGeo, carbonMat);
  rearWingMain.position.set(0, 1.18, 2.26);
  rearWingMain.rotation.x = 0.18;
  rearWingMain.castShadow = true;
  chassisGroup.add(rearWingMain);

  const rearDrsGeo = new THREE.BoxGeometry(1.72, 0.05, 0.22);
  const rearDrs = new THREE.Mesh(rearDrsGeo, liveryMat);
  rearDrs.position.set(0, 1.32, 2.38);
  rearDrs.rotation.x = 0.36;
  chassisGroup.add(rearDrs);

  const rearEpGeo = new THREE.BoxGeometry(0.05, 0.56, 0.54);
  for (const sx of [-0.88, 0.88]) {
    const ep = new THREE.Mesh(rearEpGeo, liveryMat);
    ep.position.set(sx, 1.12, 2.28);
    ep.castShadow = true;
    chassisGroup.add(ep);
  }

  const rearPylonGeo = new THREE.BoxGeometry(0.05, 0.5, 0.22);
  const rearPylon = new THREE.Mesh(rearPylonGeo, carbonMat);
  rearPylon.position.set(0, 0.92, 2.22);
  chassisGroup.add(rearPylon);

  const rainLightGeo = new THREE.BoxGeometry(0.16, 0.12, 0.08);
  const rainLight = new THREE.Mesh(rainLightGeo, taillightMat);
  rainLight.position.set(0, 0.42, 2.38);
  chassisGroup.add(rainLight);
  geometries.push(rearWingMainGeo, rearDrsGeo, rearEpGeo, rearPylonGeo, rainLightGeo);

  // 7. Twin F1 Rocket Thruster Pods (LatheGeometry Bell Nozzles flanking Rear Diffuser)
  const nozzlePoints = [
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.16, 0.14),
    new THREE.Vector2(0.13, 0.26),
    new THREE.Vector2(0.2, 0.48),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzlePoints, 18);
  nozzleGeo.rotateX(Math.PI / 2);
  const coreGeo = new THREE.CircleGeometry(0.14, 16);
  const flameGeo = new THREE.ConeGeometry(0.14, 1.55, 14, 1, true);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.775);
  const podHousingGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.65, 14);
  podHousingGeo.rotateX(Math.PI / 2);
  geometries.push(nozzleGeo, coreGeo, flameGeo, podHousingGeo);

  const flameCones: THREE.Mesh[] = [];
  const thrusterCores: THREE.Mesh[] = [];

  for (const sx of [-0.36, 0.36]) {
    const housing = new THREE.Mesh(podHousingGeo, carbonMat);
    housing.position.set(sx, 0.66, 1.82);
    chassisGroup.add(housing);

    const nozzle = new THREE.Mesh(nozzleGeo, titaniumMat);
    nozzle.position.set(sx, 0.66, 1.98);
    nozzle.castShadow = true;
    chassisGroup.add(nozzle);

    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(sx, 0.66, 2.47);
    chassisGroup.add(core);
    thrusterCores.push(core);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(sx, 0.66, 2.48);
    flame.visible = false;
    chassisGroup.add(flame);
    flameCones.push(flame);
  }

  const boostLight = new THREE.PointLight(0x38bdf8, 0, 16, 1.8);
  boostLight.position.set(0, 0.7, 3.1);
  chassisGroup.add(boostLight);

  // 8. Exposed Carbon Wishbone Suspension Arms + Open-Wheel F1 Slick Tires
  const wishboneGeo = new THREE.BoxGeometry(0.76, 0.035, 0.14);
  geometries.push(wishboneGeo);
  const wheelCoords: [number, number, number, boolean][] = [
    [-0.98, 0.36, -1.56, true], // FL
    [0.98, 0.36, -1.56, true], // FR
    [-1.02, 0.4, 1.48, false], // RL (wider rear slicks)
    [1.02, 0.4, 1.48, false], // RR
  ];

  for (const [wx, wy, wz] of wheelCoords) {
    const armUpper = new THREE.Mesh(wishboneGeo, carbonMat);
    armUpper.position.set(wx * 0.56, wy + 0.09, wz);
    armUpper.rotation.z = wx < 0 ? -0.1 : 0.1;
    chassisGroup.add(armUpper);

    const armLower = new THREE.Mesh(wishboneGeo, carbonMat);
    armLower.position.set(wx * 0.56, wy - 0.08, wz);
    chassisGroup.add(armLower);
  }

  const frontTireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 24);
  frontTireGeo.rotateZ(Math.PI / 2);
  const rearTireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.44, 24);
  rearTireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const stripeGeo = new THREE.TorusGeometry(0.28, 0.018, 6, 24);
  stripeGeo.rotateY(Math.PI / 2);
  const nutGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.45, 8);
  nutGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.36, 0.38, 0.045);
  geometries.push(frontTireGeo, rearTireGeo, rimGeo, stripeGeo, nutGeo, spokeGeo);

  const wheelKnuckles: THREE.Group[] = [];
  const wheels: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const [wx, wy, wz, isFront] = wheelCoords[i];
    const knuckle = new THREE.Group();
    knuckle.position.set(wx, wy, wz);
    root.add(knuckle);
    if (isFront) wheelKnuckles.push(knuckle);

    const wheelGroup = new THREE.Group();
    knuckle.add(wheelGroup);
    wheels.push(wheelGroup);

    const tire = new THREE.Mesh(isFront ? frontTireGeo : rearTireGeo, tireMat);
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(rim);

    const nut = new THREE.Mesh(nutGeo, wheelNutMat);
    wheelGroup.add(nut);

    // Red Pirelli-style sidewall ring on outer tire face
    const sideRing = new THREE.Mesh(stripeGeo, tireRingMat);
    sideRing.position.x = wx < 0 ? -(isFront ? 0.172 : 0.222) : (isFront ? 0.172 : 0.222);
    wheelGroup.add(sideRing);

    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      wheelGroup.add(spoke);
    }
  }

  return {
    root,
    chassisGroup,
    wheelKnuckles: [wheelKnuckles[0], wheelKnuckles[1]],
    wheels: [wheels[0], wheels[1], wheels[2], wheels[3]],
    flameCones: [flameCones[0], flameCones[1]],
    thrusterCores: [thrusterCores[0], thrusterCores[1]],
    taillightMat,
    boostLight,
    updateVisuals: (car: CarState, isBraking: boolean, timeSec: number) => {
      root.position.set(car.x, car.y, car.z);
      root.rotation.y = car.yaw;

      shadowMesh.position.y = Math.max(0.03, 0.03 - car.suspensionOffset * 0.4);
      shadowMat.opacity = car.grounded ? 0.6 : Math.max(0.14, 0.6 - car.y * 0.04);

      chassisGroup.position.y = car.suspensionOffset;
      chassisGroup.rotation.x = car.pitch;
      chassisGroup.rotation.z = car.roll;

      wheelKnuckles[0].rotation.y = car.steerAngle;
      wheelKnuckles[1].rotation.y = car.steerAngle;
      for (let i = 0; i < 4; i++) {
        wheels[i].rotation.x = -car.wheelSpin;
      }

      // F1 ERS / Rain Light flashes rapidly when boosting or glows bright on braking
      if (car.isBoosting) {
        taillightMat.emissiveIntensity = Math.sin(timeSec * 28) > 0 ? 4.8 : 1.0;
      } else {
        taillightMat.emissiveIntensity = isBraking ? 4.6 : 1.6;
      }

      const boosting = car.isBoosting;
      boostLight.intensity = boosting ? 6.0 + Math.sin(timeSec * 45) * 1.6 : 0;
      for (let i = 0; i < 2; i++) {
        const cone = flameCones[i];
        const core = thrusterCores[i];
        cone.visible = boosting;
        if (boosting) {
          const pulse = 0.86 + Math.sin(timeSec * 65 + i * 2.1) * 0.24;
          cone.scale.set(0.95, 0.95, pulse * 1.25);
          core.scale.setScalar(1.1);
          (core.material as THREE.MeshBasicMaterial).color.setHex(0xe0f2fe);
        } else {
          core.scale.setScalar(0.68);
          (core.material as THREE.MeshBasicMaterial).color.setHex(0x1e40af);
        }
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
