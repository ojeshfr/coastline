// Reverse only V172 world hook additions for historical byte-pinned oracles.
// Live geometry probes continue to run against actual current world.js.
import assert from 'node:assert/strict';
export function reverseV172Shoulder(s){
 const remove="\nimport {decorateStonegateShoulderMaterial} from './stonegate-shoulder-material.js';";
 assert.equal(s.split(remove).length,2,'exact V172 import');
 const a='return decorateStonegateShoulderMaterial(m);';
 assert.equal(s.split(a).length,2,'exact V172 material wrapper');
 return s.replace(remove,'').replace(a,'return m;');
}
