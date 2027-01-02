import assert from 'node:assert/strict';
import {ShaderLib} from './docs/vendor/three.module.js';
import {adaptExteriorShader,exteriorWeatherUniforms} from './docs/exterior-ibl.js';
for(const role of ['glass','paint']){
 const shader={...ShaderLib.standard,uniforms:{}};
 const env=exteriorWeatherUniforms();
 assert.ok(adaptExteriorShader(shader,env,role));
 const f=shader.fragmentShader;
 assert.ok(f.includes('#include <opaque_fragment>'));
 assert.equal(f.includes('vec3 paneN='),role==='glass');
 if(role==='glass'){
  assert.ok(f.includes('reflect(-eye,paneN)'));
  assert.ok(f.includes('mix(.069,.318,paneMask)'));
  assert.ok(f.includes('pow(1.-incidence,5.)'));
  assert.ok(!f.includes('float horizontal=1.44*vPane.x'));
 }
}
console.log('Glass tint, reflected ray and filtered probe apply only to glass.');
