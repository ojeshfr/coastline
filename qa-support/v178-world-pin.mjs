// Exact two V176 world hooks and four V177 hooks. Reverse only those
// before every previously verified V175 historical pin.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reverseV176Understory} from './v176-understory-pin.mjs';
import {reverseV177InlandRock} from './v177-inland-rock-pin.mjs';
export function reverseV178World(src){
 const s=reverseV176Understory(reverseV177InlandRock(src));
 assert.equal(createHash('sha256').update(s).digest('hex'),'7ca6b0731d432cb1ae57c126467ae3b52f37800ca29dcdbf1d4bda0bd73c7184','exact immediate V175 world recovered');
 return s;
}
