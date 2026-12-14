import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCityCourseFromCheckpoints,
  buildRouteCourse,
  CITY_CENTER,
  distanceMetersLatLng,
  headingDegToYaw,
  latLngToLocalXZ,
  localXZToLatLng,
  metersPerPixelAtZoom,
  yawToHeadingDeg,
} from './geo';

test('localXZToLatLng and latLngToLocalXZ round-trip with sub-centimeter accuracy across 4 km', () => {
  const origin = localXZToLatLng(0, 0);
  assert.ok(Math.abs(origin.lat - CITY_CENTER.lat) < 1e-9);
  assert.ok(Math.abs(origin.lng - CITY_CENTER.lng) < 1e-9);

  const testPoints = [
    { x: 1250, z: -2100 },
    { x: -3400, z: 1850 },
    { x: 0, z: 4000 },
    { x: -4000, z: -4000 },
  ];

  for (const pt of testPoints) {
    const ll = localXZToLatLng(pt.x, pt.z);
    const back = latLngToLocalXZ(ll.lat, ll.lng);
    assert.ok(Math.abs(back.x - pt.x) < 0.01, `X drift too large: ${back.x} vs ${pt.x}`);
    assert.ok(Math.abs(back.z - pt.z) < 0.01, `Z drift too large: ${back.z} vs ${pt.z}`);
  }
});

test('North (-Z) and East (+X) sign conventions align with Google Maps coordinates', () => {
  // Moving 1000m North (z = -1000) increases latitude
  const north = localXZToLatLng(0, -1000);
  assert.ok(north.lat > CITY_CENTER.lat);
  assert.ok(Math.abs(north.lng - CITY_CENTER.lng) < 1e-9);

  // Moving 1000m East (x = +1000) increases longitude
  const east = localXZToLatLng(1000, 0);
  assert.ok(east.lng > CITY_CENTER.lng);
  assert.ok(Math.abs(east.lat - CITY_CENTER.lat) < 1e-9);

  const dist = distanceMetersLatLng(CITY_CENTER, east);
  assert.ok(Math.abs(dist - 1000) < 0.1);
});

test('yawToHeadingDeg and headingDegToYaw map North=0, East=90, South=180, West=270', () => {
  assert.equal(Math.round(yawToHeadingDeg(0)), 0);
  assert.equal(Math.round(yawToHeadingDeg(-Math.PI / 2)), 90);
  assert.equal(Math.round(yawToHeadingDeg(Math.PI)), 180);
  assert.equal(Math.round(yawToHeadingDeg(Math.PI / 2)), 270);

  assert.ok(Math.abs(headingDegToYaw(90) - (-Math.PI / 2)) < 1e-9);
});

test('metersPerPixelAtZoom gives accurate Web Mercator scale at Hosur latitude', () => {
  const mpp19 = metersPerPixelAtZoom(CITY_CENTER.lat, 19);
  assert.ok(mpp19 > 0.25 && mpp19 < 0.35, `Expected ~0.29 m/px at zoom 19, got ${mpp19}`);
});

test('buildCityCourseFromCheckpoints and buildRouteCourse generate stunt rings and ramps', () => {
  const course = buildCityCourseFromCheckpoints([]);
  assert.ok(course.checkpoints.length >= 6);
  assert.ok(course.stuntRings.length >= 6);
  assert.ok(course.ramps.length >= 2);
  assert.ok(course.nitroCanisters.length >= 6);

  const p0 = localXZToLatLng(0, 0);
  const p1 = localXZToLatLng(0, -600);
  const p2 = localXZToLatLng(400, -900);
  const routeCourse = buildRouteCourse([p0, p1, p2]);
  assert.ok(routeCourse.stuntRings.length >= 4);
  assert.ok(routeCourse.ramps.length >= 1);
  assert.ok(routeCourse.nitroCanisters.length >= 4);
});
