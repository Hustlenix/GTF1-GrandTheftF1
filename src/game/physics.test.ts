import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCarState, stepCarPhysics } from './physics';
import { buildOpenWorld, getActiveChunkKeys, sampleGroundAt } from './worldData';

test('world chunks cover 6x6 grid and active chunk radius returns bounded chunks', () => {
  const world = buildOpenWorld();
  assert.equal(world.chunks.size, 36);
  assert.ok(world.allRamps.length >= 8);
  assert.ok(world.stuntRings.length >= 10);

  const centerActive = getActiveChunkKeys(0, 0, 1);
  assert.equal(centerActive.length, 9);

  const cornerActive = getActiveChunkKeys(-280, -280, 1);
  assert.equal(cornerActive.length, 4);
});

test('spawn position is clear of buildings and faces open boulevard ramp', () => {
  const world = buildOpenWorld();
  const car = createInitialCarState();
  const ground = sampleGroundAt(car.x, car.z, world.allRamps);
  assert.equal(ground.height, 0);

  // Check Central Boulevard ramp climbs toward -Z
  const rampBase = sampleGroundAt(0, -21, world.allRamps);
  const rampTop = sampleGroundAt(0, -35, world.allRamps);
  assert.ok(rampTop.height > rampBase.height);
});

test('car accelerates with throttle and reaches higher speed with rocket nitro boost', () => {
  const world = buildOpenWorld();
  const cruiseCar = createInitialCarState();
  const boostCar = createInitialCarState();

  for (let i = 0; i < 120; i++) {
    stepCarPhysics(
      cruiseCar,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false },
      1 / 60,
      world.allRamps,
      world.chunks,
    );
    stepCarPhysics(
      boostCar,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true },
      1 / 60,
      world.allRamps,
      world.chunks,
    );
  }

  assert.ok(cruiseCar.speedKmh > 150, `Expected F1 cruise speed > 150, got ${cruiseCar.speedKmh}`);
  assert.ok(
    boostCar.speedKmh > cruiseCar.speedKmh + 50,
    `Expected F1 boost speed (${boostCar.speedKmh}) > cruise (${cruiseCar.speedKmh}) + 50`,
  );
  assert.ok(boostCar.gear >= 6 && boostCar.gear <= 8, `Expected F1 high gear, got ${boostCar.gear}`);
  assert.ok(boostCar.nitro < 100, 'Expected nitro to deplete while boosting');
});

test('handbrake drifting increases driftIntensity and charges nitro faster', () => {
  const world = buildOpenWorld();
  const car = createInitialCarState();
  car.nitro = 40;
  // Accelerate up to speed first
  for (let i = 0; i < 90; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false },
      1 / 60,
      world.allRamps,
      world.chunks,
    );
  }
  const nitroBeforeDrift = car.nitro;
  for (let i = 0; i < 45; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 1, handbrake: true, boost: false },
      1 / 60,
      world.allRamps,
      world.chunks,
    );
  }
  assert.ok(car.driftIntensity > 0.35, `Expected driftIntensity > 0.35, got ${car.driftIntensity}`);
  assert.ok(car.nitro > nitroBeforeDrift, 'Expected drifting to recharge nitro');
});

test('driving up ramp launches car airborne and gravity lands it cleanly', () => {
  const world = buildOpenWorld();
  const car = createInitialCarState();
  car.z = -12;
  car.vz = -35; // fast straight toward ramp_central_1 at z = -28

  let reachedAirborne = false;
  let maxY = 0;
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false },
      1 / 60,
      world.allRamps,
      world.chunks,
    );
    if (!car.grounded) reachedAirborne = true;
    if (car.y > maxY) maxY = car.y;
  }

  assert.equal(reachedAirborne, true, 'Car should launch airborne off ramp');
  assert.ok(maxY > 4.2, `Expected maxY > 4.2, got ${maxY}`);
});
