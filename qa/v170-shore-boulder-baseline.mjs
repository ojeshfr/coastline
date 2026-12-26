// Exact historical reconstruction: remove only the eight V170-owned hooks.
// Old hash pins remain unchanged, so any unrelated source edit still fails.
import assert from 'node:assert/strict';
export const V170_Boulder_HOOKS=Object.freeze([
 "\nimport {ShoreBoulders} from './shore-boulder-model.js';",
 "this._shoreBoulders=new ShoreBoulders(this);",
 "this._shoreBoulders?.suspend();",
 "this._shoreBoulders?.beginRefill();",
 "if(this._shoreBoulders?.eligible())this._shoreBoulders.register(t.rocks[ri],m.count-1,roadX(zz),WATER);",
 "\n this._shoreBoulders?.endRefill();",
 "this._shoreBoulders?.sync(z);",
 "this._shoreBoulders?.dispose();"
]);
export function stripV170BoulderHooks(src){
 const lf=src.replaceAll('\r\n','\n');
 let s=lf;for(const h of V170_Boulder_HOOKS){assert.equal(s.split(h).length,2,'exact V170 owned hook missing or duplicated: '+h);s=s.replace(h,'');}
 return s;
}
