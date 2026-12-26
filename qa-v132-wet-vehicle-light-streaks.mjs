import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {createCar, updateCarVisual} from './docs/cars.js';
import {STREAK_MAX, STREAK_RANGE, createStreakUniforms, packVehicleLights,
  roadLightStreakGLSL, roadLightStreakApplyGLSL} from './docs/road-light-streaks.js';

// Actual car fixtures: lamp meshes and brake material come from cars.js.
const player = createCar('gt');
const actor = (z, {active = true, visible = true, brake = false, type = 'sedan'} = {}) => {
  const model = createCar(type, undefined, {traffic: true});
  model.position.set(1.75, 0, z);
  model.visible = visible;
  return {active, model, brakeState: brake};
};
assert(player.getObjectByName('bulbs'), 'player has lit headlamp meshes');
assert(!actor(0).model.getObjectByName('bulbs'), 'traffic has no lit headlamp mesh');

const u = createStreakUniforms(T.Vector4);
const vectors = [...u.uStreakPos.value, ...u.uStreakAxis.value];
assert.equal(vectors.length, STREAK_MAX * 2);

// Three nearest within range, ordered, player always first.
const actors = [actor(-90), actor(-20, {brake: true}), actor(-60), actor(35),
  actor(-5, {active: false}), actor(-6, {visible: false}), actor(-(STREAK_RANGE + 1))];
assert.equal(packVehicleLights(u, player, actors, true), 4);
assert.equal(u.uStreakCount.value, 4);
assert.deepEqual(u.uStreakPos.value.map(v => v.z), [0, -20, 35, -60]);
assert(u.uStreakAxis.value[0].w > 0, 'player headlamps');
assert.deepEqual(u.uStreakAxis.value.slice(1).map(v => v.w), [0, 0, 0], 'no traffic headlamps');
assert(u.uStreakAxis.value[1].z > u.uStreakAxis.value[2].z, 'braking actor is brighter');
assert(Math.abs(u.uStreakAxis.value[0].x) < 1e-9 && u.uStreakAxis.value[0].y === -1, 'forward is -z');
assert.equal(u.uStreakPos.value[0].w, player.userData.length / 2);

// Player brake state follows the material updateCarVisual actually shows.
const tail = u.uStreakAxis.value[0].z;
updateCarVisual(player, {brake: true});
packVehicleLights(u, player, [], true);
assert(u.uStreakAxis.value[0].z > tail);
updateCarVisual(player, {brake: false});
packVehicleLights(u, player, [], true);
assert.equal(u.uStreakAxis.value[0].z, tail);
assert.equal(u.uStreakCount.value, 1);

// Disabled and garage cases pack nothing; vectors are reused, never replaced.
assert.equal(packVehicleLights(u, player, actors, false), 0);
assert.equal(u.uStreakCount.value, 0);
assert.equal(packVehicleLights(u, null, actors, true), 0);
assert.deepEqual([...u.uStreakPos.value, ...u.uStreakAxis.value].map((v, i) => v === vectors[i]),
  vectors.map(() => true));

// Actual world.js material and setter.
const url = new URL('./docs/world.js', import.meta.url);
const source = fs.readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  source + '\nexport {wetRoadMaterial, lowRoadMaterial};'
).toString('base64'));

const compile = (material, lib) => {
  const shader = {uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader};
  material.onBeforeCompile(shader);
  return shader;
};
const high = compile(m.wetRoadMaterial(null, u, {}, {}), T.ShaderLib.physical);
const frag = high.fragmentShader;
assert.equal(high.uniforms.uStreakCount, u.uStreakCount);
assert.equal(frag.split(roadLightStreakGLSL).length, 2, 'declarations injected once');
assert.equal(frag.split(roadLightStreakApplyGLSL).length, 2, 'applied once');
assert(frag.indexOf(roadLightStreakApplyGLSL) < frag.indexOf('#include <opaque_fragment>'));
assert(frag.indexOf('float wetFilm=0.') < frag.indexOf(roadLightStreakApplyGLSL));
assert(frag.indexOf('uniform float uRoadRetroStrength;') >= 0 &&
  frag.indexOf('uniform float uRoadRetroStrength;') < frag.indexOf(roadLightStreakApplyGLSL));
// Dry/day/garage parity: the only output write is behind the zero count guard.
assert.match(roadLightStreakApplyGLSL.trim(), /^if\(uStreakCount>0&&wetFilm\+wetPuddle>\.001\)\{[^{}]*\}$/);
assert.doesNotMatch(roadLightStreakGLSL + roadLightStreakApplyGLSL, /sampler|texture|fwidth|dFd/);

const low = compile(m.lowRoadMaterial(null, {}), T.ShaderLib.lambert);
assert.doesNotMatch(low.fragmentShader, /Streak/);

const world = {quality: 'high', _weather: {wetness: .8}, _roadWetUniforms: u,
  _roadRetroUniforms: {uRoadRetroStrength: {value: .8}}};
const set = (p = player) => m.World.prototype.setVehicleLights.call(world, p, actors);
assert.equal(set(), 4);
assert.equal(set(null), 0);
world._weather.wetness = 0; assert.equal(set(), 0);
world._weather.wetness = .8; world._roadRetroUniforms.uRoadRetroStrength.value = 0; assert.equal(set(), 0);
world._roadRetroUniforms.uRoadRetroStrength.value = .8; world.quality = 'low'; assert.equal(set(), 0);

console.log('qa-v132 wet vehicle light streaks: OK');
