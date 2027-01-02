/**
 * Coastline player gearbox. Each physics tick supplies a pedal value with
 * one integrated shift cut, plus the gear's wheel-force and overrun limits.
 *
 * const transmission = new Powertrain(car, sim.speed);
 * const gas = transmission.beginStep(car,sim.speed,input.gas,input.brake,dt);
 * stepSteering(sim,car,{gas,brake:input.brake,steer:input.steer},dt,mode,{driveline:transmission.driveline});
 * const telemetry = transmission.telemetry(sim.speed); // actual post-step speed
 *
 * reset(car,speed) on new vehicle/reset (not on every camera/render update).
 * Use beginStep at the same fixed simulation rate as driving.js, never RAF.
 * telemetry is pure/read-only and may be sampled whenever the HUD renders.
 */
const TAU=Math.PI*2,MAX_DT=.10;
const cap=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,fallback=0)=>Number.isFinite(v)?v:fallback;
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const freezeProfile=(p)=>Object.freeze({...p,ratios:Object.freeze(p.ratios.slice())});

// Generic fictional gearing. Effective tyre radii match the original models;
// gear/final-drive ratios and shift calibration are independently chosen, not
// the specs of any third-party production car. The high gears have sufficient
// RPM headroom for each existing calibrated top speed.
export const POWERTRAIN_PROFILES=Object.freeze({
  gt:freezeProfile({radius:.345,ratios:[3.60,2.20,1.52,1.18,.97,.82],finalDrive:3.85,
    idle:780,redline:7000,stall:2550,lockSpeed:7.4,upLow:2200,upHigh:6500,
    downLow:1250,downHigh:3850,shiftSeconds:.160,shiftDepth:.18,hold:.44}),
  apex:freezeProfile({radius:.345,ratios:[3.25,2.25,1.67,1.32,1.08,.91,.74],finalDrive:4.15,
    idle:900,redline:8400,stall:3300,lockSpeed:8.0,upLow:2500,upHigh:7850,
    downLow:1500,downHigh:4950,shiftSeconds:.115,shiftDepth:.16,hold:.38}),
  porsche:freezeProfile({radius:.345,ratios:[3.50,2.30,1.70,1.33,1.10,.91,.77,.64],finalDrive:4.10,
    idle:850,redline:7600,stall:2950,lockSpeed:7.5,upLow:2300,upHigh:7130,
    downLow:1400,downHigh:4350,shiftSeconds:.135,shiftDepth:.16,hold:.40}),
  sedan:freezeProfile({radius:.325,ratios:[3.55,2.14,1.47,1.14,.93,.74],finalDrive:4.10,
    idle:740,redline:6500,stall:2200,lockSpeed:6.5,upLow:2180,upHigh:6000,
    downLow:1220,downHigh:3400,shiftSeconds:.205,shiftDepth:.16,hold:.54}),
  suv:freezeProfile({radius:.385,ratios:[3.85,2.28,1.57,1.14,.92,.78],finalDrive:4.75,
    idle:760,redline:5800,stall:2050,lockSpeed:6.0,upLow:2040,upHigh:5300,
    downLow:1160,downHigh:3050,shiftSeconds:.235,shiftDepth:.18,hold:.60})
});
// Torque shape for the fictional garage cars. Speeds are fractions of
// redline. The last column is maximum closed-throttle resisting torque
// per vehicle mass (N m / kg). These are game calibrations.
function curve(rated,idleTorque,peakAt,peakTorque,overrun){
  return Object.freeze({rated,idleTorque,peakAt,peakTorque,overrun});
}
const curves=Object.freeze({
  gt:curve(.84,.63,.47,1.14,.042),
  apex:curve(.86,.60,.57,1.17,.047),
  porsche:curve(.83,.61,.51,1.15,.044),
  sedan:curve(.83,.65,.46,1.14,.036),
  suv:curve(.79,.71,.40,1.13,.032)
});
const idFor=(car)=>Object.hasOwn(POWERTRAIN_PROFILES,car?.id)?car.id:'sedan';
const validSpeed=(speed)=>cap(finite(speed),0,150);
export function wheelRpm(speed,radius){return validSpeed(speed)*60/(TAU*Math.max(.05,finite(radius,.325)));}
export function lockedEngineRpm(profile,gear,speed){
  const index=cap(Math.trunc(finite(gear,1))-1,0,profile.ratios.length-1);
  return wheelRpm(speed,profile.radius)*profile.ratios[index]*profile.finalDrive;
}

// Exact mean of a sin² torque dip through the consumed portion of a shift.
// Its integral is independent of the simulation timestep, has zero slope at
// the endpoints, and never increases throttle above the user's input.
function shiftLossIntegral(t0,t1,duration){
  return (t1-t0)*.5-duration/(4*Math.PI)*
    (Math.sin(TAU*t1/duration)-Math.sin(TAU*t0/duration));
}

export class Powertrain {
  constructor(car={id:'gt'},speed=0,{shiftDynamics=true}={}){
    this.driveline={drivePerPower:0,overrun:0};
    this._dynamics=!!shiftDynamics;this.reset(car,speed);
  }
  reset(car,speed=0){
    this._id=idFor(car);this._profile=POWERTRAIN_PROFILES[this._id];
    this._demand=0;this._lastV=validSpeed(speed);this._gear=this._cruiseGear(this._lastV);
    this._from=this._to=this._gear;this._elapsed=this._duration=0;
    this._cooldown=0;this._shiftCount=0;this._completed=0;this._clock=0;
    this._sport=false;this._liftAge=Infinity;this._lastPedal=0;this._torque=1;this._lastReason='reset';
    this._sampleDrive(this._lastV);return this;
  }
  // Rejoin a plausible cruise gear if an externally reset/repositioned car
  // starts already moving. No artificial clutch flare or missed history.
  _cruiseGear(v){
    const p=this._profile;
    if(lockedEngineRpm(p,p.ratios.length,v)>p.redline*.97)return p.ratios.length;
    for(let g=p.ratios.length;g>1;g--){const rpm=lockedEngineRpm(p,g,v);
      if(rpm>=p.downLow*1.14&&rpm<=p.redline*.97)return g;
    }
    return 1;
  }
  _cancelShiftForCut(v){
    this._gear=this._cruiseGear(v);this._from=this._to=this._gear;
    this._elapsed=this._duration=0;this._cooldown=.12;
    this._liftAge=Infinity;this._lastPedal=0;this._lastReason='reposition';
  }
  _startShift(gear,reason){
    if(gear===this._gear)return;
    const p=this._profile;
    this._from=this._gear;this._to=gear;this._elapsed=0;
    this._duration=p.shiftSeconds*(this._sport?.78:1)+.035*Math.max(0,Math.abs(gear-this._gear)-1);
    this._shiftCount++;this._lastReason=reason;
  }
  _choose(v,brake){
    const p=this._profile,g=this._gear,n=p.ratios.length;
    const rpm=lockedEngineRpm(p,g,v);
    // Low-load cruise shifts early. Higher pedal load raises the RPM band,
    // with deliberate hysteresis so the next gear stays useful and doesn't
    // immediately downshift back. Brake demand suppresses normal upshifts.
    const demand=Math.pow(this._demand,1.5);
    let up=mix(p.upLow,p.upHigh,demand),down=mix(p.downLow,p.downHigh,demand)+brake*210;
    if(this._sport){
      // Lift memory is finite. Holding a ratio on corner entry should not
      // hold the engine against its limiter or indefinitely on a long coast.
      const fade=1-smooth(cap((this._liftAge-1.25)/2.00,0,1));
      const reserve=p.redline*(.49+.20*fade);
      up=Math.max(up,reserve*(1-demand)+p.upHigh*demand);
      // Footbrake selects a progressively higher minimum engine band; brakes
      // still deliver exactly the player's original physical braking demand.
      const brakeBand=smooth(cap((brake-.08)/.70,0,1));
      down=Math.max(down,p.downLow + p.redline*(.050+.20*brakeBand));
    }
    const emergency=rpm>p.redline*.975;
    if(this._cooldown>0&&!emergency)return;
    const liftHold=this._sport&&this._liftAge<1.25;
    if(g<n&&rpm>=up&&((brake<.25&&!liftHold)||emergency)){
      const after=lockedEngineRpm(p,g+1,v);
      if(after>down*1.055||emergency)this._startShift(g+1,'upshift');
      return;
    }
    if(g<=1||rpm>=down)return;
    const limit=Math.min(p.redline*.92,up*.92);
    if(lockedEngineRpm(p,g-1,v)>limit)return;
    let target=g-1;
    if(this._demand>.58||brake>.50||rpm<p.idle*.95){
      const floor=this._demand>.58?Math.min(limit,down*1.18):down*1.04;
      while(target>1&&lockedEngineRpm(p,target,v)<floor){
        if(lockedEngineRpm(p,target-1,v)>limit)break;target--;
      }
    }
    this._startShift(target,this._demand>.58?'kickdown':this._sport&&brake>.3?'brake-downshift':'downshift');
  }
  /** Mark one fixed simulation step; returns gas in [0,driverGas].
   * Never call twice for one driving tick. Brake still goes straight through
   * to the existing dynamics, which applies brake override as before. */
  beginStep(car,speed,gas,brake,dt,sport=false,manual=false,shift=0){
    const v=validSpeed(speed);gas=cap(finite(gas),0,1);brake=cap(finite(brake),0,1);
    dt=cap(finite(dt),0,MAX_DT);
    if(idFor(car)!==this._id)this.reset(car,v);
    if(dt===0)return gas;
    if(!manual&&Math.abs(v-this._lastV)>12)this._cancelShiftForCut(v);
    this._lastV=v;this._clock+=dt;
    // Smooth only gear selection/slip, not user throttle or brake response.
    const demand=gas*(1-brake);
    const nowSport=sport===true;
    if(nowSport!==this._sport){this._sport=nowSport;this._liftAge=Infinity;this._lastPedal=demand;}
    if(nowSport){
      // Detect a recent, committed pedal lift regardless of whether the
      // controller release was digital or smoothed over several frames.
      if(demand>=.65){this._lastPedal=demand;this._liftAge=Infinity;}
      else if(demand<.26&&this._lastPedal>=.65){this._liftAge=0;this._lastPedal=demand;}
      else this._liftAge+=dt;
      if(v<1){this._liftAge=Infinity;this._lastPedal=demand;}
    }
    this._demand+=(demand-this._demand)*(1-Math.exp(-10*dt));
    this._cooldown=Math.max(0,this._cooldown-dt);
    if(manual){
      if(shift && this._duration===0){
        const target=cap(this._gear+Math.sign(shift),1,this._profile.ratios.length);
        if(lockedEngineRpm(this._profile,target,v)<=this._profile.redline)
          this._startShift(target,'manual');
      }
      const rpm=lockedEngineRpm(this._profile,this._gear,v);
      gas*=1-smooth(cap((rpm/this._profile.redline-.97)/.03,0,1));
    }else if(v<.32&&demand<.13){
      this._gear=1;this._from=this._to=1;this._duration=this._elapsed=0;
    }else if(this._duration===0)this._choose(v,brake);
    let multiplier=1;
    if(this._duration>0){
      const duration=this._duration,t0=this._elapsed,t1=Math.min(duration,t0+dt);
      if(this._dynamics){const depth=this._profile.shiftDepth;
        multiplier=1-depth*shiftLossIntegral(t0,t1,duration)/dt;}
      this._elapsed=t1;
      if(t1>=duration-1e-9){
        this._gear=this._to;this._from=this._gear;this._to=this._gear;
        this._elapsed=this._duration=0;this._completed++;
        this._cooldown=Math.max(0,this._profile.hold-(dt-(t1-t0)));
      }
    }
    this._torque=cap(multiplier,0,1);
    this._sampleDrive(v);
    return gas*this._torque;
  }
  _ratio(){
    const r=this._profile.ratios;
    if(!this._duration)return r[this._gear-1];
    return mix(r[this._from-1],r[this._to-1],smooth(this._elapsed/this._duration));
  }
  _rpmAt(v,coupled){
    const p=this._profile;
    // Torque-converter/clutch slip approximation below walking/launch speed.
    // As speed rises, coupling becomes kinematically exact; throttle cannot
    // freely rev a locked gearbox at steady road speed.
    const slip=1-smooth(cap(v/p.lockSpeed,0,1));
    const launch=p.idle+(p.stall-p.idle)*Math.pow(this._demand,.72);
    return Math.max(p.idle,coupled+slip*Math.max(0,launch-coupled));
  }
  _sampleDrive(v){
    const p=this._profile,c=curves[this._id];
    const reduction=this._ratio()*p.finalDrive;
    const locked=wheelRpm(v,p.radius)*reduction;
    const rpm=this._rpmAt(v,locked);
    const band=smooth(cap((rpm-p.idle)/(p.redline*c.peakAt-p.idle),0,1));
    const torque=mix(c.idleTorque,c.peakTorque,band);
    // Torque = rated power / rated angular speed. Reflect it through the
    // gear and tire radius. The driving model still limits power and grip.
    const leverage=reduction/p.radius;
    this.driveline.drivePerPower=torque*leverage/(p.redline*c.rated*TAU/60);
    // Open the automatic clutch near idle even with manual gear selection.
    // Use wheel-coupled RPM here so launch flare cannot drag a car to a stop.
    const engaged=smooth(cap((locked/p.idle-1)/.8,0,1));
    const rev=cap(locked/p.redline,0,1);
    this.driveline.overrun=c.overrun*leverage*(.25+.75*rev)*engaged*this._torque;
  }
  /** Read-only snapshot computed from ACTUAL speed after the physics tick.
   * RPM in a locked gear comes directly from tyre circumference, selected
   * gear and final drive. A smooth ratio blend during shift is a simplified
   * coupling approximation, not a claim of a modeled clutch transmission. */
  telemetry(speed=this._lastV){
    const p=this._profile,v=validSpeed(speed),shifting=this._duration>0;
    const progress=shifting?cap(this._elapsed/this._duration,0,1):1;
    const ratio=this._ratio();
    const wheel=wheelRpm(v,p.radius),coupled=wheel*ratio*p.finalDrive;
    const rpm=this._rpmAt(v,coupled);
    return Object.freeze({gear:this._gear,targetGear:this._to,gearCount:p.ratios.length,
      ratio,totalRatio:ratio*p.finalDrive,wheelRpm:wheel,lockedRpm:coupled,rpm,
      idleRpm:p.idle,redline:p.redline,slipRpm:Math.max(0,rpm-coupled),
      shifting,shiftProgress:progress,shiftTorqueMultiplier:this._torque,
      shiftCount:this._shiftCount,completedShifts:this._completed,lastShiftReason:this._lastReason});
  }
}
