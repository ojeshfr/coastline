import assert from 'node:assert/strict';
// Remove only the V179 High road cache-key suffix in historical world pins.
export function reverseV179Road(src){
 const a='coast-desktop-wet-asphalt-3-retro-drywear-v46-detail-v48-strada-v51-worldchip-v179';
 assert.equal(src.split(a).length,2,'exact V179 road program key');
 return src.replace(a,a.replace('-worldchip-v179',''));
}
