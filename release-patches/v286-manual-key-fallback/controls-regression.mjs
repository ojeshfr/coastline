import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const loc=path.resolve(process.argv[2]);
const {Controls}=await import(pathToFileURL(path.join(loc,'controls.js')));
const {VehicleSwitches}=await import(pathToFileURL(path.join(loc,'vehicle-switches.js')));
const win=new EventTarget(); let pads=[]; win.navigator={getGamepads:()=>pads};win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;
const doc=Object.assign(new EventTarget(),{nodeType:9,defaultView:win,hidden:false,hasFocus:()=>true,querySelectorAll:()=>[]});
const controls=new Controls(doc);
function key(k,code='',repeat=false,ctrlKey=false){
 const e=Object.assign(new Event('keydown',{cancelable:true}),{key:k,code,repeat,ctrlKey});win.dispatchEvent(e);return [controls.takeShift(),e.defaultPrevented];
}
const a=key('E'),b=key('q');
assert.deepEqual(key('e','KeyE'),[1,true]);
assert.deepEqual(key('q','KeyQ'),[-1,true]);
assert.equal(key('e','',true)[0],0);
assert.deepEqual(key('q','',false,true),[0,false]);
const buttons=Array.from({length:8},()=>({pressed:false,value:0}));
pads=[{index:0,connected:true,mapping:'standard',axes:[0],buttons}];
controls.sample();buttons[5].pressed=true;controls.sample();assert.equal(controls.takeShift(),1);controls.sample();assert.equal(controls.takeShift(),0);buttons[5].pressed=false;buttons[4].pressed=true;controls.sample();assert.equal(controls.takeShift(),-1);
const sw=new VehicleSwitches();const held={gas:1,brake:.5};sw.toggleEngine(held);assert.deepEqual([sw.driveInput(held).gas,sw.driveInput(held).brake,sw.cutPropulsion],[0,.5,true]);sw.toggleEngine(held);assert.equal(sw.driveInput(held).gas,0);sw.driveInput({gas:0,brake:0});assert.equal(sw.driveInput(held).gas,1);
controls.dispose();console.log(JSON.stringify({fallback:[a,b],controller:'pass',engine:'pass'}));assert.deepEqual([a,b],[[1,true],[-1,true]]);