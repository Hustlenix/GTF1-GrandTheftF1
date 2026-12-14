import * as THREE from 'three';
import type { BuildingDef, CameraMode, CarState, GamePhase, WorldChunk } from './types';
import { getActiveChunkKeys } from './worldData';

export interface CameraRig {
  addTrauma: (amount: number) => void;
  snapToCar: (car: CarState) => void;
  snapToTitle: (car: CarState, camera: THREE.PerspectiveCamera) => void;
  update: (
    camera: THREE.PerspectiveCamera,
    car: CarState,
    phase: GamePhase,
    mode: CameraMode,
    dt: number,
    timeSec: number,
    chunks: Map<string, WorldChunk>,
  ) => void;
}

export function createCameraRig(): CameraRig {
  const currentPos = new THREE.Vector3(6.5, 4.2, 48);
  const currentLook = new THREE.Vector3(0, 1.2, 34);
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  let currentFov = 58;
  let trauma = 0;
  let smoothedCamYaw = 0;

  return {
    addTrauma: (amount: number) => {
      trauma = Math.min(1, trauma + amount);
    },
    snapToCar: (car: CarState) => {
      smoothedCamYaw = car.yaw;
      const fwdX = -Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      currentPos.set(car.x - fwdX * 8.6, car.y + 3.4, car.z - fwdZ * 8.6);
      currentLook.set(car.x + fwdX * 6, car.y + 1.25, car.z + fwdZ * 6);
    },
    snapToTitle: (car: CarState, camera: THREE.PerspectiveCamera) => {
      const angle = 0.58;
      const radius = 9.0;
      currentPos.set(
        car.x + Math.sin(angle) * radius,
        car.y + 3.3,
        car.z + Math.cos(angle) * radius,
      );
      currentLook.set(car.x, car.y + 1.1, car.z - 6);
      camera.position.copy(currentPos);
      camera.lookAt(currentLook);
      camera.fov = 56;
      camera.updateProjectionMatrix();
    },
    update: (camera, car, phase, mode, dt, timeSec, chunks) => {
      const clampedDt = Math.min(dt, 0.05);

      if (phase === 'title') {
        // Live World Camera Tour from 3/4 hero showcase angle looking toward downtown vista
        const angle = 0.62 + timeSec * 0.18;
        const radius = 9.2;
        desiredPos.set(
          car.x + Math.sin(angle) * radius,
          car.y + 3.4 + Math.sin(timeSec * 0.45) * 0.35,
          car.z + Math.cos(angle) * radius,
        );
        desiredLook.set(car.x, car.y + 1.1, car.z - 6);
        const k = 1 - Math.exp(-3.5 * clampedDt);
        currentPos.lerp(desiredPos, k);
        currentLook.lerp(desiredLook, k);
        camera.position.copy(currentPos);
        camera.lookAt(currentLook);
        if (Math.abs(camera.fov - 56) > 0.05) {
          camera.fov += (56 - camera.fov) * k;
          camera.updateProjectionMatrix();
        }
        return;
      }

      // Smoothly chase the car's heading (with slight lag during drifts for GTA V feel)
      let yawDelta = car.yaw - smoothedCamYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      const yawFollowRate = car.driftIntensity > 0.35 ? 3.8 : 7.5;
      smoothedCamYaw += yawDelta * (1 - Math.exp(-yawFollowRate * clampedDt));

      const fwdX = -Math.sin(smoothedCamYaw);
      const fwdZ = -Math.cos(smoothedCamYaw);

      const speedFactor = Math.min(1, car.speedKmh / 220);

      if (mode === 'hood') {
        const carFwdX = -Math.sin(car.yaw);
        const carFwdZ = -Math.cos(car.yaw);
        desiredPos.set(
          car.x + carFwdX * 0.4,
          car.y + 1.48 + car.suspensionOffset,
          car.z + carFwdZ * 0.4,
        );
        desiredLook.set(
          car.x + carFwdX * 26,
          car.y + 1.3 + car.pitch * 6,
          car.z + carFwdZ * 26,
        );
      } else {
        const baseDist = mode === 'far' ? 11.5 : 8.2;
        const baseHeight = mode === 'far' ? 4.3 : 3.15;
        const dist = baseDist + speedFactor * 1.8 + (car.isBoosting ? 1.1 : 0);
        const height = baseHeight + speedFactor * 0.45;

        desiredPos.set(
          car.x - fwdX * dist,
          Math.max(1.2, car.y + height),
          car.z - fwdZ * dist,
        );

        // Pull camera inward if desiredPos intersects a nearby building footprint
        const keys = getActiveChunkKeys(desiredPos.x, desiredPos.z, 1);
        for (let k = 0; k < keys.length; k++) {
          const chunk = chunks.get(keys[k]);
          if (!chunk) continue;
          for (let i = 0; i < chunk.buildings.length; i++) {
            const b: BuildingDef = chunk.buildings[i];
            if (desiredPos.y > b.height) continue;
            const hw = b.width * 0.5 + 1.0;
            const hd = b.depth * 0.5 + 1.0;
            if (
              Math.abs(desiredPos.x - b.x) < hw &&
              Math.abs(desiredPos.z - b.z) < hd
            ) {
              // Pull halfway toward car
              desiredPos.lerp(new THREE.Vector3(car.x, car.y + 2.4, car.z), 0.55);
            }
          }
        }

        desiredLook.set(
          car.x + fwdX * (8 + speedFactor * 5),
          car.y + 1.25 + (car.grounded ? 0 : Math.min(2, car.vy * 0.05)),
          car.z + fwdZ * (8 + speedFactor * 5),
        );
      }

      const posDamp = mode === 'hood' ? 28 : 10.5;
      const lookDamp = mode === 'hood' ? 30 : 14.0;
      currentPos.lerp(desiredPos, 1 - Math.exp(-posDamp * clampedDt));
      currentLook.lerp(desiredLook, 1 - Math.exp(-lookDamp * clampedDt));

      camera.position.copy(currentPos);
      camera.lookAt(currentLook);

      // Decaying trauma^2 shake on impacts, boost ignition, and rough landings
      if (trauma > 0.001) {
        const shake = trauma * trauma;
        camera.rotation.z += (Math.random() - 0.5) * 0.045 * shake;
        camera.rotation.x += (Math.random() - 0.5) * 0.03 * shake;
        trauma = Math.max(0, trauma - 2.4 * clampedDt);
      }

      // Dynamic speed & rocket boost FOV kick
      const targetFov =
        (mode === 'hood' ? 68 : 62) +
        speedFactor * 11 +
        (car.isBoosting ? 9.5 : 0);
      currentFov += (targetFov - currentFov) * (1 - Math.exp(-6.5 * clampedDt));
      if (Math.abs(camera.fov - currentFov) > 0.05) {
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
