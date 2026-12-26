// V98: the gt coupé leaves the garage but stays as AI traffic; old saves migrate to porsche; new players start in apex.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createContext,Script} from 'node:vm';
import {CAR_TYPES,GARAGE_CAR_TYPES,RETIRED_PLAYER_CARS,DEFAULT_PLAYER_CAR_ID,resolvePlayerCarId,createCar} from './docs/cars.js';

// Catalogue is unchanged; the garage list is the same objects without gt.
assert.deepEqual(CAR_TYPES.map(c=>c.id),['gt','apex','sedan','suv','porsche']);assert.equal(CAR_TYPES[0].name,'Marée GT');
assert.deepEqual(GARAGE_CAR_TYPES.map(c=>c.id),['apex','sedan','suv','porsche']);assert.ok(GARAGE_CAR_TYPES.every(c=>CAR_TYPES.includes(c)));
assert.ok(Object.isFrozen(GARAGE_CAR_TYPES)&&Object.isFrozen(RETIRED_PLAYER_CARS));assert.deepEqual({...RETIRED_PLAYER_CARS},{gt:'porsche'});assert.equal(DEFAULT_PLAYER_CAR_ID,'apex');

for(const car of GARAGE_CAR_TYPES)assert.equal(resolvePlayerCarId(car.id),car.id);
assert.equal(resolvePlayerCarId('gt'),'porsche');
for(const bad of [undefined,null,0,1,NaN,true,'','GT','van','constructor','__proto__','toString','hasOwnProperty',{},['gt'],['porsche'],{toString:()=>'gt'}])assert.equal(resolvePlayerCarId(bad),DEFAULT_PLAYER_CAR_ID);

// Real main.js source, sliced by the same markers as qa-porsche-garage.mjs.
const main=readFileSync(new URL('./docs/main.js',import.meta.url),'utf8');
const slice=(from,to)=>{const a=main.indexOf(from),b=main.indexOf(to);assert.ok(a>=0&&b>a,'missing marker '+from);return main.slice(a,b);};
const source=slice('function renderGarage(){','function openOverlay(')+'\n'+slice('function readPrefs(){','function resetFpsMeasurement(');
assert.ok(main.includes('let selected=DEFAULT_PLAYER_CAR_ID,'),'new player default');

function harness(raw){
 const store=new Map(raw===undefined?[]:[['coastline-v1',raw]]),writes=[];
 const list={children:[],contains:()=>false,replaceChildren(){this.children=[];},append(b){this.children.push(b);}};
 const document={activeElement:null,createElement(){const attr={};return {attr,children:[],style:{setProperty(){}},setAttribute(k,v){attr[k]=v;},append(...nodes){this.children.push(...nodes);},focus(){}};}};
 const ctx=createContext({CAR_TYPES,GARAGE_CAR_TYPES,resolvePlayerCarId,$:()=>list,document,selected:DEFAULT_PLAYER_CAR_ID,sim:{speed:0,acceleration:0,lateralAcceleration:0},first:false,buildVehicle(){},
  localStorage:{getItem:k=>store.get(k)??null,setItem(k,v){writes.push(k);store.set(k,v);}},mobile:false,resolutionMode:'auto',cameraMode:'chase',qualityMode:'auto',trafficMode:'normal',timeMode:'live',weatherMode:'changing',steeringMode:'freeroam',chaseStyle:'close',driftCameraMode:'on',cinematicMode:'on',scenicPlanarEnabled:false,scenicPlanarAuto:true,performanceInspectorEnabled:false,fpsCounterEnabled:true,WEATHER_MODES:['changing','clear','rain']});
 new Script(source).runInContext(ctx);
 const run=code=>new Script(code).runInContext(ctx);
 return {ctx,list,store,writes,run};
}
function assertGarage(h){
 h.run('renderGarage()');assert.equal(h.list.children.length,4);
 assert.deepEqual(h.list.children.map(b=>b.children[1].children[0].textContent),GARAGE_CAR_TYPES.map(c=>c.name));
 const pressed=h.list.children.filter(b=>b.attr['aria-pressed']==='true');assert.equal(pressed.length,1);
 assert.equal(pressed[0].children[1].children[0].textContent,GARAGE_CAR_TYPES.find(c=>c.id===h.ctx.selected).name);
}

// A saved gt migrates; every other preference survives, with the same key and schema.
const old={car:'gt',camera:'cockpit',quality:'low',traffic:'busy',time:'night',weather:'rain',steering:'drift',chaseStyle:'wide',driftCamera:'off',cinematic:'off',resolution:'720',scenicPlanar:'off',scenicPlanarVersion:2,performanceInspector:'on',fpsCounter:'off'};
const migrated=harness(JSON.stringify(old));migrated.run('readPrefs()');assert.equal(migrated.ctx.selected,'porsche');
assert.equal(migrated.writes.length,0,'reading preferences must not write storage');
migrated.run('savePrefs()');assert.deepEqual(migrated.writes,['coastline-v1']);assert.deepEqual(JSON.parse(migrated.store.get('coastline-v1')),{...old,car:'porsche'});
assertGarage(migrated);

for(const id of ['apex','sedan','suv','porsche']){
 const h=harness(JSON.stringify({...old,car:id}));h.run('readPrefs()');assert.equal(h.ctx.selected,id);h.run('savePrefs()');assert.deepEqual(JSON.parse(h.store.get('coastline-v1')),{...old,car:id});assertGarage(h);
}

// Missing, corrupt and unknown saves leave a valid selection; unknown ids do not replace the current one.
for(const raw of [undefined,'broken json','null','{}',...['van','constructor','__proto__',null,7].map(car=>JSON.stringify({car}))]){
 const h=harness(raw);h.run('readPrefs()');assert.equal(h.ctx.selected,DEFAULT_PLAYER_CAR_ID);assertGarage(h);
 h.ctx.selected='porsche';h.run('readPrefs()');assert.equal(h.ctx.selected,'porsche');
}

// The retired model is still available to AI traffic.
const traffic=createCar('gt',undefined,{traffic:true});assert.equal(traffic.userData.typeId,'gt');assert.ok(traffic.getObjectByName('paint'));

console.log('PASS garage retirement: catalogue unchanged, four garage cards, resolver edges, saved gt migration and traffic gt');
