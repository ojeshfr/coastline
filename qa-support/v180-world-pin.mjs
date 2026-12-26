// Undo the exact V188 hazel method and V179 road cache-key hunk before existing V178 pins.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reverseV179Road} from './v179-road-pin.mjs';
import {reverseV188HazelWorld} from './v188-hazel-world-pin.mjs';
export function reverseV180Road(src){
 const s=reverseV179Road(reverseV188HazelWorld(src));
 assert.equal(createHash('sha256').update(s).digest('hex'),'99f3f19ca8cde35682bb1cc975f7a47e7b5a504406d3f437a7993925ee572560','exact V178 world recovered');
 return s;
}
