/* Original player-only session switches. No persistence or new physics model. */
export class VehicleSwitches {
 constructor(){this.engineOn=true;this.awaitPedalRelease=false;this.headlights='auto';}
 toggleEngine(input={}){
  this.engineOn=!this.engineOn;
  this.awaitPedalRelease=this.engineOn&&(input.gas>.05||input.brake>.05);
  return this.engineOn;
 }
 cycleHeadlights(){this.headlights=this.headlights==='auto'?'on':this.headlights==='on'?'off':'auto';return this.headlights;}
 driveInput(input){
  if(this.awaitPedalRelease&&!(input.gas>.05||input.brake>.05))this.awaitPedalRelease=false;
  if(this.engineOn&&!this.awaitPedalRelease)return input;
  return {...input,gas:0,engineOff:true};
 }
 get cutPropulsion(){return !this.engineOn||this.awaitPedalRelease;}
 transmission(tx){
  return this.engineOn?tx:Object.freeze({...tx,gear:'N',targetGear:'N',rpm:0,lockedRpm:0,slipRpm:0,shifting:false,shiftProgress:1,shiftTorqueMultiplier:0});
 }
 beam(state){return this.headlights==='off'?0:this.headlights==='on'?Math.max(760,state.headlightIntensity):state.headlightIntensity;}
}
