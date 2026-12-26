import assert from 'node:assert/strict';
const RULES=[
  [
    "import {ShoreBoulders} from './shore-boulder-model.js';",
    "import {ShoreBoulders} from './shore-boulder-model.js';\nimport {createInlandRockMaterial,inlandRockDesktop} from './inland-rock-material.js';"
  ],
  [
    "this.rockHigh=stoneGeometry();this.rockLow=stoneGeometry(0);",
    "this.rockHigh=stoneGeometry();this.rockLow=stoneGeometry(0);this.rockMatHigh=createInlandRockMaterial(this.propMat,this._photoUniforms);this._inlandRockDesktop=inlandRockDesktop();"
  ],
  [
    "this.rocks.geometry=mobile?this.rockLow:this.rockHigh;readyWater",
    "this.rocks.geometry=mobile?this.rockLow:this.rockHigh;this.rocks.material=!mobile&&this._inlandRockDesktop?this.rockMatHigh:this.propMat;readyWater"
  ],
  [
    "this.roadMatHigh,this.propMat,this.propMatHigh,this.signMat",
    "this.roadMatHigh,this.propMat,this.propMatHigh,this.rockMatHigh,this.signMat"
  ]
];
export function reverseV177InlandRock(src){
 let s=src.replaceAll('\r\n','\n');
 for(const [old,live] of RULES){assert.equal(s.split(live).length,2,'missing/repeated exact V177 rock material hook: '+live.slice(0,80));s=s.replace(live,old);}
 return s;
}
