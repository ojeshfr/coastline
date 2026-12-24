import * as THREE from './vendor/three.module.js';
// Original fictional Route C1, shared atlas and fixed district indexing.
const LABELS=Object.freeze(['OPEN HEADLAND','TERRACE VILLAGE','RAVINE INLET','BEACON WOODS','HARBOUR CAPE']);
const DESCRIPTORS=Object.freeze(['COASTAL OVERLOOK','VILLAGE APPROACH','ARCH & VIADUCT','WOODLAND DRIVE','HARBOUR APPROACH']);
const W=512,H=176,COLS=2,ROWS=3;
export function regionIndex(id){const k=((-id%18)+18)%18;return k>=1&&k<=2?0:k>=3&&k<=4?1:k>=5&&k<=8?2:k>=9&&k<=12?3:4;}
export function regionEntry(id){return [1,3,5,9,13].includes(((-id%18)+18)%18);}
export function regionAtlasUV(id){const k=regionIndex(id),x=k%COLS,y=Math.floor(k/COLS);return [(x*W+3)/(W*COLS),1-((y+1)*H-3)/(H*ROWS),((x+1)*W-3)/(W*COLS),1-(y*H+3)/(H*ROWS)];}
export function createWayfindingAtlas(canvasFactory){const c=canvasFactory(W*COLS,H*ROWS);if(!c)return null;const g=c.getContext('2d');if(!g)return null;
 g.fillStyle='#16453b';g.fillRect(0,0,c.width,c.height);
 for(let k=0;k<LABELS.length;k++){g.save();g.translate(k%COLS*W,Math.floor(k/COLS)*H);g.beginPath();g.rect(3,3,W-6,H-6);g.clip();g.fillStyle='#1c5545';g.fillRect(0,0,W,H);g.strokeStyle='#e2e4cf';g.lineWidth=3;g.strokeRect(9,9,W-18,H-18);
 g.fillStyle='#ecedde';g.fillRect(25,26,65,44);g.fillStyle='#234c42';g.font='bold 29px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('C1',57.5,49);
 g.textAlign='left';g.fillStyle='#f4f1dd';g.font='bold 39px Arial,sans-serif';for(let size=38;size>=28&&g.measureText(LABELS[k]).width>314;size--)g.font=`bold ${size}px Arial,sans-serif`;
 g.fillText(LABELS[k],111,49,314);g.strokeStyle='#b7c4aa';g.lineWidth=1.5;g.beginPath();g.moveTo(26,95);g.lineTo(415,95);g.stroke();
 g.font='23px Arial,sans-serif';g.fillStyle='#dde4cf';g.fillText(DESCRIPTORS[k],27,125);
 g.strokeStyle='#f4f1dd';g.lineWidth=10;g.lineCap='square';g.lineJoin='miter';g.beginPath();g.moveTo(462,139);g.lineTo(462,42);g.moveTo(443,62);g.lineTo(462,42);g.lineTo(481,62);g.stroke();g.restore();}
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;texture.name='Coastline fictional district wayfinding';return texture;}
