import assert from 'node:assert/strict';
import {bindAudioControls} from './docs/audio-ui.js';
import {CarAudio} from './docs/car-audio.js';
const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
function page(){
 const el={driveAudioVolume:new EventTarget(),exhaustVolume:new EventTarget()};
 const doc=Object.assign(new EventTarget(),{getElementById:id=>el[id]});
 const audio=new CarAudio({allowApproxSynth:true});
 const driver=bindAudioControls(doc,audio,{status:()=>({})},{storage});
 return {driver,audio,el};
}
const one=page();
assert.equal(one.el.exhaustVolume.value,'100');
for(const [slider,level] of [[one.el.exhaustVolume,'0'],[one.el.driveAudioVolume,'43']]){
 slider.value=level;slider.dispatchEvent(new Event('input'));
}
assert.equal(one.audio.popVolume,0);assert.equal(one.audio.volume,.43);
one.driver.dispose();
one.el.exhaustVolume.value='100';one.el.exhaustVolume.dispatchEvent(new Event('input'));
assert.equal(one.audio.popVolume,0);
const two=page();
assert.equal(two.audio.volume,.43);assert.equal(two.audio.popVolume,0);
assert.equal(two.el.exhaustVolume.value,'0');assert.equal(two.el.driveAudioVolume.value,'43');
two.driver.dispose();
storage.getItem=()=>{throw Error('blocked storage')};
const three=page();
assert.equal(three.audio.volume,.56);assert.equal(three.audio.popVolume,1);three.driver.dispose();
console.log('Mix, independent mute, reload, unbind, storage fallback passed');
