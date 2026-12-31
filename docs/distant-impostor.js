export const RIDGE_START = -1536;
export const RIDGE_END = 768;
const RIDGE_FEATHER = 192;
export const RIDGE_BACK_COLUMN = 14;
const RIDGE_IMAGE = new URL('./assets/environment/winter-ridge.png', import.meta.url).href;
const WIDTH = 2172;
const HEIGHT = 724;

function smooth(low, high, value) {
 const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
 return t * t * (3 - 2 * t);
}

export function ridgeWeight(z, snow, rain) {
 return smooth(-1450, -1190, z) * (1 - smooth(40, 240, z))
  * smooth(.48, .84, snow) * (1 - smooth(.015, .10, rain));
}

export function ridgeIndex(geometry, columns) {
 const {index} = geometry;
 let full;
 let trimmed;
 let active = false;
 return function setTrimmed(next) {
  if (active === next) return;
  if (!trimmed) {
   full = index.array.slice();
   const compact = new full.constructor(full.length);
   const position = geometry.getAttribute('position');
   let count = 0;
   for (let i = 0; i < full.length; i += 6) {
    const first = full[i];
    const z0 = position.getZ(first);
    const z1 = position.getZ(first + columns);
    if (first % columns >= RIDGE_BACK_COLUMN &&
        z0 >= RIDGE_START + RIDGE_FEATHER && z1 <= RIDGE_END - RIDGE_FEATHER) continue;
    compact.set(full.subarray(i, i + 6), count);
    count += 6;
   }
   trimmed = compact.slice(0, count);
  }
  active = next;
  index.array.set(active ? trimmed : full);
  index.needsUpdate = true;
  geometry.setDrawRange(0, active ? trimmed.length : Infinity);
 };
}

// Complementary coverage in the terrain and cutout. The overlap ramps on
// fixed world rows, independent of the currently streamed massif window.
export const RIDGE_COVERAGE_GLSL = `
uniform float uRidgeWeight;
float ridgeCoverage(float z) {
 return uRidgeWeight * smoothstep(${RIDGE_START.toFixed(1)}, ${(RIDGE_START + RIDGE_FEATHER).toFixed(1)}, z)
  * (1. - smoothstep(${(RIDGE_END - RIDGE_FEATHER).toFixed(1)}, ${RIDGE_END.toFixed(1)}, z));
}
float ridgeDither() {
 vec2 pixel = floor(gl_FragCoord.xy);
 return fract(52.9829189 * fract(dot(pixel, vec2(.06711056, .00583715))));
}
`;

function ridgeMesh(THREE, texture, air, weight) {
 // Hold the lower edge behind the midrange flanks. The high edge at
 // the saddle scales the photograph to the angular height of the old peaks.
 const footX = -1040, summitX = -880, bottom = -21, top = 320;
 const geometry = new THREE.BufferGeometry();
 geometry.setAttribute('position', new THREE.Float32BufferAttribute([
  footX, bottom, RIDGE_START, summitX, top, RIDGE_START, summitX, top, RIDGE_END, footX, bottom, RIDGE_END,
 ], 3));
 const u0 = 4 / WIDTH, u1 = 2168 / WIDTH;
 const v0 = 1 - 552 / HEIGHT, v1 = 1 - 252 / HEIGHT;
 geometry.setAttribute('uv', new THREE.Float32BufferAttribute([u0,v0, u0,v1, u1,v1, u1,v0], 2));
 geometry.setIndex([0, 1, 2, 0, 2, 3]);
 const material = new THREE.ShaderMaterial({
  transparent:true, depthWrite:false,
  uniforms: {...air, uRidgeWeight: weight, uRidgeMap: {value: texture}},
  vertexShader: `
   varying vec2 vRidgeUv;
   varying vec3 vRidgeWorld;
   void main() {
    vRidgeUv = uv;
    vRidgeWorld = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vRidgeWorld, 1.);
   }`,
  fragmentShader: `
   uniform sampler2D uRidgeMap;
   uniform vec3 uMassifHorizon, uMassifZenith, uMassifSolar, uMassifSolarColor;
   uniform float uMassifNear, uMassifMist, uMassifSnow, uMassifCloud;
   varying vec2 vRidgeUv;
   varying vec3 vRidgeWorld;
   ${RIDGE_COVERAGE_GLSL}
   void main() {
    float coverage = ridgeCoverage(vRidgeWorld.z);
    if (coverage <= .001) discard;
    vec4 ridge = texture2D(uRidgeMap, vRidgeUv);
    if (ridge.a < .025) discard;
    vec3 ray = vRidgeWorld - cameraPosition;
    float d = max(length(ray), 1.);
    float mist = uMassifMist;
    float scale = mix(1., .62, uMassifSnow);
    float layer = exp(-max(0., vRidgeWorld.y + 11.6) / 105.);
    float airEnd = mix(2510., 1730., mist);
    float visible = exp(-scale * ((.00037 + .00135 * mist) * max(0., d - .64 * uMassifNear)
     + (.00059 + .00130 * mist) * layer * max(0., d - uMassifNear)))
     * (1. - smoothstep(airEnd - 620., airEnd, d));
    if (visible < .0018) discard;
    vec3 air = mix(uMassifHorizon, uMassifZenith, pow(max(0., ray.y / d), .45));
    float day = smoothstep(-.16, .24, uMassifSolar.y);
    float clouds = smoothstep(.42, .96, uMassifCloud);
    vec3 illumination = mix(vec3(.19, .24, .33), vec3(.87, .90, .96), day);
    illumination += uMassifSolarColor * (.13 * day * (1. - clouds));
    gl_FragColor = vec4(mix(air, ridge.rgb * illumination * .72, visible), coverage * smoothstep(.025,.70,ridge.a));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
 });
 const mesh = new THREE.Mesh(geometry, material);
 mesh.name = 'Across-bay winter ridge impostor';
 mesh.visible = false;
 mesh.matrixAutoUpdate = false;
 return mesh;
}

export class WinterRidge {
 constructor(THREE, parent, air, weight) {
  this.THREE = THREE;
  this.parent = parent;
  this.air = air;
  this.weight = weight;
  this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  this.requested = false;
  this.disposed = false;
  this.fade = 0;
 }

 update(z, weather, dt, setTrimmed) {
  if (this.disposed) return;
  const wanted = this.reducedMotion?.matches ? 0 : ridgeWeight(z, weather.snow, weather.rain);
  if (!wanted) this.fade = 0;
  if (wanted > 0 && !this.requested && typeof document !== 'undefined') this.load();
  if (wanted > 0 && this.mesh) this.fade = Math.min(1, this.fade + Math.max(0, Math.min(.12, dt)) * 2.5);
  const blend = this.mesh ? this.fade * wanted : 0;
  this.weight.value = blend;
  if (this.mesh) this.mesh.visible = blend > 0;
  setTrimmed?.(blend === 1);
 }

 load() {
  this.requested = true;
  try {
   new this.THREE.TextureLoader().load(RIDGE_IMAGE, texture => {
    if (this.disposed || texture.image?.naturalWidth !== WIDTH || texture.image?.naturalHeight !== HEIGHT) {
     texture.dispose();
     return;
    }
    try {
     texture.colorSpace = this.THREE.SRGBColorSpace;
     this.mesh = ridgeMesh(this.THREE, texture, this.air, this.weight);
     this.texture = texture;
     this.parent.add(this.mesh);
    } catch {
     if (this.mesh) {
      this.parent.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
     }
     this.mesh = this.texture = null;
     texture.dispose();
    }
   }, undefined, () => {});
  } catch {
   // Optional local image. Leave the original geometry available on failure.
  }
 }

 dispose() {
  this.disposed = true;
  this.weight.value = 0;
  if (!this.mesh) return;
  this.parent.remove(this.mesh);
  this.mesh.geometry.dispose();
  this.mesh.material.dispose();
  this.texture.dispose();
  this.mesh = this.texture = null;
 }
}
