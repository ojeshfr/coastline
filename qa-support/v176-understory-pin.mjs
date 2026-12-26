import assert from 'node:assert/strict';
// Historical source pins remove only V176's two verified world hooks.
export function reverseV176Understory(src){
 const a="\nimport {buildStonegateUnderstory} from './stonegate-understory.js';";
 const b="\nif(bypass&&!mobile)tile.stonegateUnderstory=buildStonegateUnderstory(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});";
 assert.equal(src.split(a).length,2,'exact V176 import');assert.equal(src.split(b).length,2,'exact V176 hook');
 return src.replace(a,'').replace(b,'');
}
