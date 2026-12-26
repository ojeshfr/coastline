// Reverse only three independently tested V174 add-only town source hunks
// for older historical comparisons. No prior expected hashes are changed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export function reverseV174Balcony(source){
 let s=source.replaceAll('\r\n','\n');
 const hunks=[
  "\nimport {appendTownBalconyLife} from './town-balcony-life.js';",
  "  // High only, after all historical town ranges and placement planning.\n  const balconyLife=mobile?[]:appendTownBalconyLife(b,plan.buildings,{tint,mult});\n",
  "    balconyLife,\n"
 ];
 for(const h of hunks){assert.equal(s.split(h).length,2,'exact V174 balcony hunk');s=s.replace(h,'');}
 assert.equal(createHash('sha256').update(s).digest('hex'),'bc663acb6bfe4d0f205587321bddd2d56f9a2c18588a8df454c64e93fc3998dd','exact independent V168 town source');
 return s;
}
