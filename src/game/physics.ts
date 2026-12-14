import {
  BuildingDef,
  CarState,
  InputState,
  PhysicsStepEvents,
  RampDef,
  WorldChunk,
} from './types';
import { CHUNK_SIZE, getActiveChunkKeys, sampleGroundAt, WORLD_HALF_SIZE } from './worldData';

const GRAVITY = 26.0;
const CAR_RADIUS = 1.65;

export function createInitialCarState(): CarState {
  return {
    x: 0,
    y: 0,
    z: 40,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0, // faces -Z straight down Central Boulevard toward ramp & skyline
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    suspensionOffset: 0,
    suspensionVel: 0,
    grounded: true,
    airTime: 0,
    nitro: 100,
    isBoosting: false,
    driftIntensity: 0,
    speedKmh: 0,
    rpmRatio: 0.15,
    gear: 1,
  };
}

export function createInitialCityCarState(x = 0, z = 0, yaw = 0): CarState {
  return {
    ...createInitialCarState(),
    x,
    y: 0,
    z,
    yaw,
  };
}

export interface PhysicsStepOptions {
  boundaryLimit?: number;
  flatWorld?: boolean;
}

export function stepCarPhysics(
  car: CarState,
  input: InputState,
  dt: number,
  ramps: RampDef[],
  chunks: Map<string, WorldChunk>,
  options?: PhysicsStepOptions,
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    impactStrength: 0,
    justLanded: false,
    landingStrength: 0,
    boostStarted: false,
  };

  const clampedDt = Math.min(Math.max(dt, 0.0001), 0.05);

  // Forward unit vector in XZ plane (yaw = 0 -> (0, -1))
  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  // Right unit vector in XZ plane (yaw = 0 -> (+1, 0))
  const rightX = Math.cos(car.yaw);
  const rightZ = -Math.sin(car.yaw);

  // Decompose horizontal velocity into car's local forward & lateral speeds
  let forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
  let lateralSpeed = car.vx * rightX + car.vz * rightZ;
  const horizSpeed = Math.hypot(car.vx, car.vz);

  // Rocket Nitro Boost logic
  const wasBoosting = car.isBoosting;
  const canBoost = input.boost && car.nitro > 0.5;
  car.isBoosting = canBoost;
  if (canBoost && !wasBoosting) {
    events.boostStarted = true;
  }

  // Smooth steering wheel angle
  const targetSteer = input.steer * 0.62;
  const steerResponse = 1 - Math.exp(-12 * clampedDt);
  car.steerAngle += (targetSteer - car.steerAngle) * steerResponse;

  // GTA V-style handling: responsive turn-in, speed-sensitive damping, handbrake drift
  const speedNorm = Math.min(1, horizSpeed / 38);
  const steerAuthority = 0.45 + 0.55 * (1 - speedNorm * 0.45);
  const reverseFlip = forwardSpeed < -1.5 ? -1 : 1;

  if (car.grounded) {
    // Drive & brake acceleration (F1 pace + Rocket Thruster Overdrive)
    const maxCruiseSpeed = 61; // ~220 km/h F1 normal top speed
    const maxBoostSpeed = 93; // ~335 km/h F1 rocket boost top speed
    const activeMaxSpeed = car.isBoosting ? maxBoostSpeed : maxCruiseSpeed;

    if (input.throttle > 0) {
      const accelCurve = Math.max(0.18, 1 - Math.max(0, forwardSpeed) / activeMaxSpeed);
      forwardSpeed += input.throttle * 36.5 * accelCurve * clampedDt;
    }

    if (input.brake > 0) {
      if (forwardSpeed > 1.2) {
        // High-downforce F1 carbon-ceramic brakes
        forwardSpeed -= input.brake * 56 * clampedDt;
      } else {
        // Reverse gear
        forwardSpeed = Math.max(-20, forwardSpeed - input.brake * 20 * clampedDt);
      }
    }

    if (car.isBoosting) {
      const boostCurve = Math.max(0.24, 1 - Math.max(0, forwardSpeed) / maxBoostSpeed);
      forwardSpeed += 52.0 * boostCurve * clampedDt;
      car.nitro = Math.max(0, car.nitro - 25 * clampedDt);
    }

    // Handbrake slows slightly and breaks rear aero/tire grip for controllable F1 power-drifts
    if (input.handbrake) {
      forwardSpeed *= Math.exp(-0.85 * clampedDt);
    } else if (input.throttle === 0 && input.brake === 0 && !car.isBoosting) {
      // Aerodynamic + rolling drag
      forwardSpeed *= Math.exp(-1.25 * clampedDt);
    }

    // F1 razor-sharp steering angular velocity
    const minTurnSpeed = Math.min(1, horizSpeed / 5.0);
    const driftTurnMultiplier = input.handbrake ? 1.52 : 1.0;
    const targetAngVel =
      car.steerAngle * 3.85 * steerAuthority * minTurnSpeed * reverseFlip * driftTurnMultiplier;
    const angLerp = 1 - Math.exp(-(input.handbrake ? 10.5 : 16.0) * clampedDt);
    car.angularVel += (targetAngVel - car.angularVel) * angLerp;

    // Speed-scaled F1 downforce lateral grip (ultra-planted unless handbraking)
    const downforceBonus = 1 + Math.min(1, horizSpeed / 55) * 0.45;
    const lateralGrip = input.handbrake ? 2.25 : 11.2 * downforceBonus;
    lateralSpeed *= Math.exp(-lateralGrip * clampedDt);

    // Compute drift intensity (0..1)
    const slipRatio = horizSpeed > 6 ? Math.min(1, Math.abs(lateralSpeed) / 13) : 0;
    car.driftIntensity = input.handbrake && horizSpeed > 8 ? Math.max(slipRatio, 0.55) : slipRatio;

    // Recharge nitro from drifting + passive ERS trickle
    if (!car.isBoosting) {
      const driftCharge = car.driftIntensity > 0.22 ? car.driftIntensity * 24 : 0;
      const trickle = 3.8;
      car.nitro = Math.min(100, car.nitro + (trickle + driftCharge) * clampedDt);
    }
  } else {
    // Mid-air control + rocket boost still propels forward!
    car.angularVel += (input.steer * 1.4 - car.angularVel) * (1 - Math.exp(-3.5 * clampedDt));
    if (car.isBoosting) {
      forwardSpeed += 30.0 * clampedDt;
      car.nitro = Math.max(0, car.nitro - 23 * clampedDt);
    } else {
      car.nitro = Math.min(100, car.nitro + 12.0 * clampedDt);
    }
    car.driftIntensity *= Math.exp(-8 * clampedDt);
  }

  // Integrate yaw
  car.yaw += car.angularVel * clampedDt;

  // Reconstruct world XZ velocity from local forward & lateral speeds
  const nextFwdX = -Math.sin(car.yaw);
  const nextFwdZ = -Math.cos(car.yaw);
  const nextRightX = Math.cos(car.yaw);
  const nextRightZ = -Math.sin(car.yaw);

  car.vx = nextFwdX * forwardSpeed + nextRightX * lateralSpeed;
  car.vz = nextFwdZ * forwardSpeed + nextRightZ * lateralSpeed;

  // Sample ground before move to apply ramp launch slope when leaving a ramp
  const flatWorld = options?.flatWorld ?? false;
  const prevGround = sampleGroundAt(car.x, car.z, ramps, flatWorld);

  // Move horizontally
  car.x += car.vx * clampedDt;
  car.z += car.vz * clampedDt;

  // Natural perimeter boundary (customizable for 8.2 km city bounds vs island bounds)
  const boundaryLimit = options?.boundaryLimit ?? WORLD_HALF_SIZE - 16;
  if (Math.abs(car.x) > boundaryLimit) {
    car.x = Math.sign(car.x) * boundaryLimit;
    car.vx *= -0.35;
    events.impactStrength = Math.max(events.impactStrength, 0.35);
  }
  if (Math.abs(car.z) > boundaryLimit) {
    car.z = Math.sign(car.z) * boundaryLimit;
    car.vz *= -0.35;
    events.impactStrength = Math.max(events.impactStrength, 0.35);
  }

  // Building collisions (only check active nearby chunks)
  const nearbyKeys = getActiveChunkKeys(car.x, car.z, 1);
  for (let k = 0; k < nearbyKeys.length; k++) {
    const chunk = chunks.get(nearbyKeys[k]);
    if (!chunk) continue;
    const buildings = chunk.buildings;
    for (let i = 0; i < buildings.length; i++) {
      const b: BuildingDef = buildings[i];
      if (car.y > b.height) continue; // flew over the building!
      const halfW = b.width * 0.5 + CAR_RADIUS;
      const halfD = b.depth * 0.5 + CAR_RADIUS;
      const dx = car.x - b.x;
      const dz = car.z - b.z;
      if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
        const penX = halfW - Math.abs(dx);
        const penZ = halfD - Math.abs(dz);
        if (penX < penZ) {
          const nx = dx >= 0 ? 1 : -1;
          car.x = b.x + nx * halfW;
          const impactSpeed = Math.abs(car.vx);
          if (nx * car.vx < 0) {
            car.vx *= -0.25;
            car.vz *= 0.85;
            events.impactStrength = Math.max(events.impactStrength, Math.min(1, impactSpeed / 30));
          }
        } else {
          const nz = dz >= 0 ? 1 : -1;
          car.z = b.z + nz * halfD;
          const impactSpeed = Math.abs(car.vz);
          if (nz * car.vz < 0) {
            car.vz *= -0.25;
            car.vx *= 0.85;
            events.impactStrength = Math.max(events.impactStrength, Math.min(1, impactSpeed / 30));
          }
        }
      }
    }
  }

  // Vertical & ramp physics
  const ground = sampleGroundAt(car.x, car.z, ramps, flatWorld);
  const wasGrounded = car.grounded;

  if (wasGrounded) {
    // If we were climbing a ramp and just stepped off its lip, transfer vertical ramp velocity!
    if (prevGround.onRamp && !ground.onRamp && prevGround.height > 0.6) {
      const rampSlopeSpeed = car.vx * prevGround.slopeX + car.vz * prevGround.slopeZ;
      car.vy = Math.max(4.5, rampSlopeSpeed * 1.15);
      car.grounded = false;
    } else if (car.y > ground.height + 0.35) {
      car.grounded = false;
    } else {
      car.y = ground.height;
      car.vy = 0;
      car.airTime = 0;
    }
  }

  if (!car.grounded) {
    car.vy -= GRAVITY * clampedDt;
    car.y += car.vy * clampedDt;
    car.airTime += clampedDt;

    if (car.y <= ground.height) {
      const impactVy = Math.abs(car.vy);
      car.y = ground.height;
      car.vy = 0;
      car.grounded = true;
      if (car.airTime > 0.18 || impactVy > 6) {
        events.justLanded = true;
        events.landingStrength = Math.min(1, impactVy / 22);
        car.suspensionVel = -Math.min(2.8, impactVy * 0.14);
      }
    }
  }

  // Suspension spring-damper (stiffer F1 pushrod feel)
  const springForce = -115 * car.suspensionOffset - 14 * car.suspensionVel;
  car.suspensionVel += springForce * clampedDt;
  car.suspensionOffset = Math.max(
    -0.22,
    Math.min(0.16, car.suspensionOffset + car.suspensionVel * clampedDt),
  );

  // Body pitch & roll (tight F1 chassis roll)
  let targetPitch = 0;
  if (car.grounded) {
    const accelPitch = (input.throttle - input.brake) * 0.025 + (car.isBoosting ? 0.032 : 0);
    const slopePitch = ground.slopeX * nextFwdX + ground.slopeZ * nextFwdZ;
    targetPitch = accelPitch + Math.atan(slopePitch);
  } else {
    targetPitch = Math.max(-0.42, Math.min(0.42, car.vy * 0.025));
  }
  const targetRoll = car.grounded
    ? -Math.max(-0.08, Math.min(0.08, car.angularVel * Math.min(1, horizSpeed / 30) * 0.028))
    : -input.steer * 0.12;

  car.pitch += (targetPitch - car.pitch) * (1 - Math.exp(-12 * clampedDt));
  car.roll += (targetRoll - car.roll) * (1 - Math.exp(-12 * clampedDt));

  // Wheel rotation & telemetry
  const finalSpeed = Math.hypot(car.vx, car.vz);
  const signedFwd = car.vx * nextFwdX + car.vz * nextFwdZ;
  car.wheelSpin += (signedFwd / 0.36) * clampedDt;
  car.speedKmh = Math.round(finalSpeed * 3.6);

  // Simulated 8-speed F1 seamless-shift gearbox RPM curve
  const speedPerGear = 42;
  const gear = Math.min(8, Math.max(1, Math.floor(car.speedKmh / speedPerGear) + 1));
  car.gear = gear;
  const gearMin = (gear - 1) * speedPerGear;
  const gearProgress = (car.speedKmh - gearMin) / speedPerGear;
  car.rpmRatio = Math.min(
    1,
    Math.max(0.2, 0.25 + gearProgress * 0.72 + (car.isBoosting ? 0.14 : 0)),
  );

  return events;
}

// Keep unused import guard clean
void CHUNK_SIZE;
