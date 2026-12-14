import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { createAudioEngine } from './audio';
import { createCameraRig } from './cameraRig';
import { createRocketCarRig } from './carMesh';
import { createChunkedWorldRenderer } from './chunkManager';
import { createInitialCarState, stepCarPhysics } from './physics';
import { createProceduralTextures } from './textures';
import type { CameraMode, CarState, GamePhase, HudSnapshot, InputState } from './types';
import { createVfxSystem } from './vfx';
import { buildOpenWorld, getDistrictName } from './worldData';

export interface GameController {
  setPhase: (phase: GamePhase) => void;
  restart: () => void;
  toggleMute: () => void;
  cycleCamera: () => void;
  setTouchInput: (partial: Partial<InputState>) => void;
  dispose: () => void;
}

export function mountGameEngine(
  container: HTMLElement,
  initialPhase: GamePhase,
  onHudUpdate: (snapshot: HudSnapshot) => void,
  onPhaseRequest: (phase: GamePhase) => void,
): GameController {
  // Detect software WebGL (SwiftShader / llvmpipe / WARP) for lossless cost scaling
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
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('data-testid', 'game-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    62,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.3,
    950,
  );

  // Studio IBL reflections via RoomEnvironment
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  // Golden-hour coastal Sky shader
  const sky = new Sky();
  sky.scale.setScalar(1800);
  scene.add(sky);
  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 6.5;
  skyUniforms['rayleigh'].value = 2.1;
  skyUniforms['mieCoefficient'].value = 0.005;
  skyUniforms['mieDirectionalG'].value = 0.82;

  const sunVec = new THREE.Vector3();
  const sunElevation = 11; // warm golden-hour angle
  const sunAzimuth = 205;
  const phi = THREE.MathUtils.degToRad(90 - sunElevation);
  const theta = THREE.MathUtils.degToRad(sunAzimuth);
  sunVec.setFromSphericalCoords(1, phi, theta);
  skyUniforms['sunPosition'].value.copy(sunVec);

  scene.fog = new THREE.FogExp2(0xd9bfa4, 0.0021);

  // Warm sun key + cool sky/ground hemisphere fill
  const hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x5c4a3d, 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe5bd, 2.35);
  sunLight.position.copy(sunVec).multiplyScalar(120);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  const shadowSpan = 55;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Procedural Textures & World Ground Layers (offset >= 0.03 on Y to avoid Z-fighting)
  const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());

  const cityGroundGeo = new THREE.PlaneGeometry(600, 600);
  cityGroundGeo.rotateX(-Math.PI / 2);
  const cityGroundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cityGridMap,
    bumpMap: textures.cityGridBump,
    bumpScale: 0.03,
    roughness: 0.85,
    metalness: 0.05,
  });
  const cityGroundMesh = new THREE.Mesh(cityGroundGeo, cityGroundMat);
  cityGroundMesh.receiveShadow = true;
  cityGroundMesh.position.y = 0;
  scene.add(cityGroundMesh);

  // Coastal sand apron extending beyond city block perimeter
  const sandGeo = new THREE.PlaneGeometry(720, 720);
  sandGeo.rotateX(-Math.PI / 2);
  const sandMat = new THREE.MeshStandardMaterial({
    color: 0xd9c29c,
    roughness: 0.94,
    metalness: 0.02,
  });
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.position.y = -0.22;
  sandMesh.receiveShadow = true;
  scene.add(sandMesh);

  // Ocean horizon water plane
  const oceanGeo = new THREE.PlaneGeometry(2400, 2400);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0e5b78,
    normalMap: textures.waterNormalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.18,
    metalness: 0.45,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -0.68;
  scene.add(oceanMesh);

  // Distant coastal mountain silhouettes (no artificial box walls)
  const hillGeo = new THREE.ConeGeometry(85, 42, 7);
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x485866,
    roughness: 0.95,
    metalness: 0.02,
  });
  const hillsInst = new THREE.InstancedMesh(hillGeo, hillMat, 14);
  const _hillDummy = new THREE.Object3D();
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 560 + (i % 3) * 65;
    _hillDummy.position.set(Math.cos(angle) * dist, -2, Math.sin(angle) * dist);
    _hillDummy.scale.set(1.4 + (i % 4) * 0.4, 0.8 + (i % 3) * 0.5, 1.2 + (i % 2) * 0.4);
    _hillDummy.rotation.y = i * 0.9;
    _hillDummy.updateMatrix();
    hillsInst.setMatrixAt(i, _hillDummy.matrix);
  }
  hillsInst.instanceMatrix.needsUpdate = true;
  hillsInst.computeBoundingSphere();
  scene.add(hillsInst);

  // Build World Data, Chunked Instanced Renderer, Car, VFX, Camera, Audio
  const world = buildOpenWorld();
  const worldRenderer = createChunkedWorldRenderer(
    world.chunks,
    world.allRamps,
    world.stuntRings,
    world.nitroCanisters,
    textures,
    isSoftwareGl,
  );
  scene.add(worldRenderer.group);

  const carRig = createRocketCarRig(textures.contactShadowMap);
  scene.add(carRig.root);

  const vfx = createVfxSystem();
  scene.add(vfx.group);

  const cameraRig = createCameraRig();
  const audio = createAudioEngine();

  let car: CarState = createInitialCarState();
  let phase: GamePhase = initialPhase;
  let cameraMode: CameraMode = 'chase';
  let score = 0;
  let ringsCollected = 0;
  let lastStuntLabel = '';
  let stuntLabelTimer = 0;
  let wasAirborne = false;
  let peakAirTime = 0;
  let driftAccumScore = 0;

  worldRenderer.updateActiveChunks(car.x, car.z, true);
  carRig.updateVisuals(car, false, 0);
  if (phase === 'playing') {
    cameraRig.snapToCar(car);
    cameraRig.update(camera, car, phase, cameraMode, 0.016, 0, world.chunks);
  } else {
    cameraRig.snapToTitle(car, camera);
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Input state (keyboard + touch)
  const keys = new Set<string>();
  const touchInput: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    boost: false,
  };
  const combinedInput: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    boost: false,
  };

  function readInput() {
    const keyThrottle = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const keyBrake = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const keyLeft = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
    const keyRight = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;

    combinedInput.throttle = Math.max(keyThrottle, touchInput.throttle);
    combinedInput.brake = Math.max(keyBrake, touchInput.brake);
    const keySteer = keyLeft - keyRight;
    combinedInput.steer = Math.abs(keySteer) > 0 ? keySteer : touchInput.steer;
    combinedInput.handbrake = keys.has('Space') || touchInput.handbrake;
    combinedInput.boost =
      keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyN') || touchInput.boost;
  }

  function resetCarPosition() {
    const currentYaw = car.yaw;
    car = createInitialCarState();
    car.yaw = currentYaw;
    carRig.updateVisuals(car, false, 0);
    cameraRig.snapToCar(car);
    worldRenderer.updateActiveChunks(car.x, car.z, true);
  }

  function fullRestart() {
    car = createInitialCarState();
    score = 0;
    ringsCollected = 0;
    lastStuntLabel = '';
    stuntLabelTimer = 0;
    for (const r of world.stuntRings) {
      r.collected = false;
      r.cooldown = 0;
    }
    for (const c of world.nitroCanisters) {
      c.cooldown = 0;
    }
    worldRenderer.updateActiveChunks(car.x, car.z, true);
    carRig.updateVisuals(car, false, 0);
    cameraRig.snapToCar(car);
    emitHud(true);
  }

  function toggleMute() {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    emitHud(true);
  }

  function cycleCamera() {
    const modes: CameraMode[] = ['chase', 'far', 'hood'];
    cameraMode = modes[(modes.indexOf(cameraMode) + 1) % modes.length];
    emitHud(true);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    audio.unlock();

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (phase === 'playing') onPhaseRequest('paused');
      else if (phase === 'paused') onPhaseRequest('playing');
      return;
    }
    if (e.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (e.code === 'KeyC' && phase === 'playing') {
      cycleCamera();
      return;
    }
    if (e.code === 'KeyR' && phase === 'playing') {
      resetCarPosition();
      return;
    }
    keys.add(e.code);
  }

  function onKeyUp(e: KeyboardEvent) {
    keys.delete(e.code);
  }

  function clearInputs() {
    keys.clear();
    touchInput.throttle = 0;
    touchInput.brake = 0;
    touchInput.steer = 0;
    touchInput.handbrake = false;
    touchInput.boost = false;
  }

  function onVisibilityChange() {
    if (document.hidden) clearInputs();
  }

  function onResize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);

  let lastTimeMs = performance.now();
  let elapsed = 0;
  let hudAccum = 0;
  let vfxEmitAccum = 0;
  let skidAccum = 0;
  let frameId = 0;
  let disposed = false;

  function emitHud(force = false) {
    if (!force && hudAccum < 0.08) return;
    hudAccum = 0;
    onHudUpdate({
      speedKmh: car.speedKmh,
      nitro: Math.round(car.nitro),
      isBoosting: car.isBoosting,
      isDrifting: car.grounded && car.driftIntensity > 0.25,
      gear: car.gear,
      rpmRatio: car.rpmRatio,
      score: Math.round(score),
      ringsCollected,
      totalRings: world.stuntRings.length,
      airTime: Number(car.airTime.toFixed(1)),
      lastStuntLabel: stuntLabelTimer > 0 ? lastStuntLabel : '',
      districtName: getDistrictName(car.x, car.z),
      cameraMode,
      muted: audio.isMuted(),
      lat: 12.72573425,
      lng: 77.8484948,
      headingDeg: 0,
      nearestDistanceM: 0,
      mapViewMode: 'vector3d',
      vector3dActive: false,
      routeSummary: null,
    });
  }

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

  function tick() {
    if (disposed) return;
    const nowMs = performance.now();
    const rawDt = Math.max(0.001, (nowMs - lastTimeMs) / 1000);
    lastTimeMs = nowMs;
    const dt = Math.min(rawDt, 0.05);

    if (phase !== 'paused') {
      elapsed += dt;
      textures.waterNormalMap.offset.x = (elapsed * 0.025) % 1;
      textures.waterNormalMap.offset.y = (elapsed * 0.015) % 1;
    }

    if (phase === 'playing') {
      readInput();
      const events = stepCarPhysics(car, combinedInput, dt, world.allRamps, world.chunks);

      if (events.boostStarted) {
        cameraRig.addTrauma(0.28);
        audio.playBoostIgnite();
      }
      if (events.impactStrength > 0.12) {
        cameraRig.addTrauma(events.impactStrength * 0.65);
        audio.playImpact(events.impactStrength);
        vfx.emitBurst(car.x, car.y + 0.7, car.z, 0xfbbf24, 10, 12);
      }
      if (events.justLanded && events.landingStrength > 0.2) {
        cameraRig.addTrauma(events.landingStrength * 0.35);
        audio.playImpact(events.landingStrength * 0.7);
        vfx.emitBurst(car.x, car.y + 0.25, car.z, 0xdbeafe, 8, 8);
      }

      // Track airtime & drift stunt scoring
      if (!car.grounded) {
        wasAirborne = true;
        peakAirTime = Math.max(peakAirTime, car.airTime);
      } else if (wasAirborne) {
        if (peakAirTime >= 0.65) {
          const airPts = Math.round(peakAirTime * 220);
          score += airPts;
          lastStuntLabel = `BIG AIR +${airPts}`;
          stuntLabelTimer = 2.0;
        }
        wasAirborne = false;
        peakAirTime = 0;
      }

      if (car.grounded && car.driftIntensity > 0.3 && car.speedKmh > 35) {
        const pts = car.driftIntensity * 95 * dt;
        score += pts;
        driftAccumScore += pts;
        if (driftAccumScore > 45) {
          lastStuntLabel = `DRIFT +${Math.round(driftAccumScore)}`;
          stuntLabelTimer = 1.4;
        }
      } else {
        driftAccumScore = 0;
      }

      if (stuntLabelTimer > 0) {
        stuntLabelTimer = Math.max(0, stuntLabelTimer - dt);
      }

      // Check Stunt Rings & Nitro Canister Pickups
      for (let i = 0; i < world.stuntRings.length; i++) {
        const ring = world.stuntRings[i];
        if (ring.cooldown > 0) {
          ring.cooldown = Math.max(0, ring.cooldown - dt);
          continue;
        }
        const dist = Math.hypot(car.x - ring.x, car.y + 0.8 - ring.y, car.z - ring.z);
        if (dist < ring.radius + 1.4) {
          ring.cooldown = 18;
          if (!ring.collected) {
            ring.collected = true;
            ringsCollected++;
          }
          car.nitro = Math.min(100, car.nitro + 45);
          score += 500;
          lastStuntLabel = 'STUNT RING +500';
          stuntLabelTimer = 2.4;
          vfx.emitBurst(ring.x, ring.y, ring.z, 0xfbbf24, 22, 16);
          audio.playRingCollect();
        }
      }

      for (let i = 0; i < world.nitroCanisters.length; i++) {
        const can = world.nitroCanisters[i];
        if (can.cooldown > 0) {
          can.cooldown = Math.max(0, can.cooldown - dt);
          continue;
        }
        const dist = Math.hypot(car.x - can.x, car.y + 0.8 - can.y, car.z - can.z);
        if (dist < 2.8) {
          can.cooldown = 15;
          car.nitro = Math.min(100, car.nitro + 40);
          score += 100;
          vfx.emitBurst(can.x, can.y + 0.6, can.z, 0x38bdf8, 12, 10);
          audio.playPickup();
        }
      }

      // Emit Rocket Thruster Flame Particles & Drift Smoke / Skidmarks
      vfxEmitAccum += dt;
      skidAccum += dt;
      const fwdX = -Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const rightX = Math.cos(car.yaw);
      const rightZ = -Math.sin(car.yaw);

      if (car.isBoosting && vfxEmitAccum >= 0.025) {
        vfxEmitAccum = 0;
        for (const sx of [-0.36, 0.36]) {
          const px = car.x - fwdX * 2.5 + rightX * sx;
          const py = car.y + 0.66 + car.suspensionOffset;
          const pz = car.z - fwdZ * 2.5 + rightZ * sx;
          vfx.emitFlame(px, py, pz, -fwdX * 16, 0.35, -fwdZ * 16);
        }
      }

      if (car.grounded && car.driftIntensity > 0.28 && car.speedKmh > 25 && skidAccum >= 0.04) {
        skidAccum = 0;
        for (const sx of [-1.02, 1.02]) {
          const wx = car.x - fwdX * 1.48 + rightX * sx;
          const wz = car.z - fwdZ * 1.48 + rightZ * sx;
          vfx.emitSmoke(wx, car.y, wz, car.vx, 0, car.vz);
          vfx.emitSkidmark(wx, car.y, wz, car.yaw);
        }
      }

      vfx.update(dt);
      worldRenderer.updateActiveChunks(car.x, car.z);
      worldRenderer.updateDynamicProps(elapsed, world.stuntRings, world.nitroCanisters);
      carRig.updateVisuals(car, combinedInput.brake > 0.1 || combinedInput.handbrake, elapsed);
      audio.updateCarTelemetry(car);

      // Keep directional sun shadow frustum centered around player car
      sunLight.position.set(
        car.x + sunVec.x * 110,
        car.y + sunVec.y * 110,
        car.z + sunVec.z * 110,
      );
      sunLight.target.position.set(car.x, car.y, car.z);
      sunLight.target.updateMatrixWorld();

      hudAccum += dt;
      emitHud(false);
    } else if (phase === 'title') {
      worldRenderer.updateDynamicProps(elapsed, world.stuntRings, world.nitroCanisters);
      carRig.updateVisuals(car, false, elapsed);
    }

    cameraRig.update(camera, car, phase, cameraMode, dt, elapsed, world.chunks);
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  emitHud(true);
  if (isSoftwareGl) {
    renderer.render(scene, camera);
    afterDraw(tick);
  } else {
    frameId = requestAnimationFrame(tick);
  }

  return {
    setPhase: (nextPhase: GamePhase) => {
      phase = nextPhase;
      audio.setPaused(nextPhase !== 'playing');
      if (nextPhase === 'playing') {
        audio.unlock();
        clearInputs();
        cameraRig.snapToCar(car);
        emitHud(true);
      }
    },
    restart: () => {
      audio.unlock();
      fullRestart();
    },
    toggleMute,
    cycleCamera,
    setTouchInput: (partial: Partial<InputState>) => {
      Object.assign(touchInput, partial);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);

      audio.dispose();
      vfx.dispose();
      carRig.dispose();
      worldRenderer.dispose();
      textures.dispose();
      cityGroundGeo.dispose();
      cityGroundMat.dispose();
      sandGeo.dispose();
      sandMat.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      hillGeo.dispose();
      hillMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
