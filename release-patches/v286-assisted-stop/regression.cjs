const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

async function load(root, patch = false) {
  const cache = new Map();
  const names = ['driving', 'road', 'powertrain', 'collision-response', 'traffic', 'cars'];
  const entry = new vm.SourceTextModule(
    names.map(name => `export * from './${name}.js';`).join('\n'),
    { identifier: path.join(root, 'fixture.mjs') },
  );
  await entry.link((href, parent) => {
    const file = path.resolve(path.dirname(parent.identifier), href);
    if (!cache.has(file)) {
      let source = fs.readFileSync(file, 'utf8');
      if (patch && path.basename(file) === 'driving.js') {
        const anchor = 'sim.heading=mix(oldHeading,heading,ease(7,dt));';
        assert.equal(source.split(anchor).length, 2);
        source = source.replace(anchor, `if(oldSpeed>0||sim.speed>0)${anchor}`);
      }
      cache.set(file, new vm.SourceTextModule(source, { identifier: file }));
    }
    return cache.get(file);
  });
  await entry.evaluate();
  return entry.namespace;
}

function driver(G, speed, z = -240, id = 'sedan') {
  const car = G.CAR_TYPES.find(c => c.id === id);
  const power = new G.Powertrain(car, speed);
  const sim = {
    x: G.roadX(z) + 5.25, z, heading: Math.atan(G.roadSlope(z)), speed,
    offset: 5.25, lateralSpeed: 0, distance: 0, nearMisses: 0, impacts: 0,
    steer: 0, shake: 0, simSeconds: 0, townBranchEnabled: true,
    ridgeSpurEnabled: true, stonegateEnabled: true, townBranchTrafficEnabled: true,
  };
  G.syncRoadPose(sim);
  G.resetDriftState(sim);
  return {
    car, sim,
    tick(mode, surface, dt, gas, brake, steer) {
      const pedal = power.beginStep(car, sim.speed, gas, brake, dt, mode === 'sport');
      G.stepSteering(sim, car, { gas: pedal, brake, steer }, dt, mode, surface);
      sim.simSeconds += dt;
      for (const key of ['x', 'y', 'z', 'heading', 'speed', 'lateralSpeed', 'distance']) {
        assert.ok(Number.isFinite(sim[key]), key);
      }
    },
  };
}

function stop(G, surface, dt, mode, steer) {
  const d = driver(G, 12);
  for (let i = 0; i < .30 / dt; i++) d.tick(mode, surface, dt, 0, 0, steer);
  const moving = [];
  while (d.sim.speed > 0 && moving.length < 600) {
    d.tick(mode, surface, dt, 0, 1, steer);
    moving.push(JSON.stringify(d.sim));
  }
  assert.equal(d.sim.speed, 0);
  const terminal = d.sim.heading;
  const pose = [d.sim.x, d.sim.y, d.sim.z, d.sim.distance];
  const hold = [];
  for (let i = 0; i < Math.round(1 / dt); i++) {
    d.tick(mode, surface, dt, 0, 1, steer);
    assert.equal(d.sim.speed, 0);
    assert.equal(Math.abs(d.sim.lateralSpeed), 0);
    assert.deepEqual([d.sim.x, d.sim.y, d.sim.z, d.sim.distance], pose);
    hold.push(JSON.stringify(d.sim));
  }
  return { moving, hold, delta: d.sim.heading - terminal };
}

function otherMode(G, mode, surface, dt) {
  const d = driver(G, mode === 'sport' ? 14 : 0, 0);
  let reverse = false, forward = false;
  const frames = [];
  for (let i = 0; i < Math.round(5 / dt); i++) {
    const braking = i * dt < 1.5;
    d.tick(mode, surface, dt, braking ? 0 : .8, braking ? 1 : 0, mode === 'sport' ? .32 : 0);
    reverse ||= d.sim.reversing === true && d.sim.speed > 0;
    forward ||= reverse && !d.sim.reversing && d.sim.speed > 0;
    frames.push(JSON.stringify(d.sim));
  }
  if (mode === 'freeroam') assert.ok(reverse && forward);
  return frames;
}

function trafficReplay(G, surface) {
  const d = driver(G, 0, 0, 'porsche'), s = d.sim;
  const traffic = new G.Traffic({ add() {} }, 'medium', { detail: 'off' });
  const body = G.createCar('porsche').userData;
  const frames = [], dt = 1 / 60;
  for (let i = 0; i < 1800 && s.distance < 455; i++) {
    const { x, z } = s;
    d.tick('assisted', surface, dt, i >= 180 ? 1 : 0, 0, 0);
    const result = traffic.update(s, dt, surface, true);
    if (result.collision) {
      s.impacts++;
      G.applyTrafficImpact(s, d.car, result.impact);
    }
    if (traffic.resolveRearContact(s, body, x, z)) G.syncRoadPose(s);
    s.nearMisses += result.nearMisses;
    s.shake *= Math.exp(-5 * dt);
    G.decayImpactFeedback(s, dt);
    frames.push(JSON.stringify([s, result, traffic.actors.map(a => [
      a.active, a.lane, a.target, a.x, a.z, a.v, a.touch, a.hit,
    ])]));
  }
  assert.ok(s.impacts > 0 && s.distance >= 455);
  return frames;
}

(async () => {
  const [, , base, candidate] = process.argv;
  assert.ok(base, 'Pass V288 docs and optionally patched docs');
  const A = await load(path.resolve(base));
  const B = await load(path.resolve(candidate ?? base), !candidate);
  const results = [];
  for (const [name, wetness, snow] of [['dry', 0, 0], ['wet', .9, 0], ['snow', 0, .92], ['native-rain', .98, 0]]) {
    const surface = { wetness, snow, gradeGravity: true };
    const yawDegreesAt60 = [];
    for (const rate of [30, 60, 120]) {
      const dt = 1 / rate;
      for (const z of [-240, 240]) for (const speed of [0, 1e-9]) {
        const d = driver(B, speed, z);
        d.sim.heading += .25;
        const before = [d.sim.x, d.sim.z, d.sim.heading, d.sim.distance];
        const stock = driver(A, speed, z); stock.sim.heading += .25;
        d.tick('assisted', surface, dt, 0, 1, 1);
        assert.equal(d.sim.speed, 0);
        if (speed > 0) {
          stock.tick('assisted', surface, dt, 0, 1, 1);
          assert.deepEqual(d.sim, stock.sim);
        } else {
          assert.deepEqual([d.sim.x, d.sim.z, d.sim.heading, d.sim.distance], before);
        }
        const stopped = [d.sim.x, d.sim.z, d.sim.heading, d.sim.distance];
        d.tick('assisted', surface, dt, 0, 1, 1);
        assert.deepEqual([d.sim.x, d.sim.z, d.sim.heading, d.sim.distance], stopped);
      }
      for (const mode of ['manual', 'assisted']) for (const steer of [-1, 0, 1]) {
        const a = stop(A, surface, dt, mode, steer);
        const b = stop(B, surface, dt, mode, steer);
        assert.deepEqual(b.moving, a.moving);
        if (mode === 'assisted') {
          if (steer) assert.ok(Math.abs(a.delta) > .001 && a.delta * steer > 0);
          assert.equal(b.delta, 0);
          if (rate === 60 && steer) yawDegreesAt60.push(a.delta * 180 / Math.PI);
        } else {
          assert.deepEqual(b.hold, a.hold);
        }
      }
      for (const mode of ['sport', 'freeroam']) {
        assert.deepEqual(otherMode(B, mode, surface, dt), otherMode(A, mode, surface, dt));
      }
    }
    const contact = trafficReplay(A, surface);
    assert.deepEqual(trafficReplay(B, surface), contact);
    results.push({ weather: name, yawDegreesAt60, trafficTicks: contact.length });
  }
  console.log(JSON.stringify(results, null, 2));
})().catch(error => {
  console.error(error.stack);
  process.exitCode = 1;
});