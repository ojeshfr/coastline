import * as THREE from './vendor/three.module.js';
// Original fictional Route C1, shared atlas and fixed district indexing.
const LABELS=Object.freeze(['OPEN HEADLAND','TERRACE VILLAGE','RAVINE INLET','BEACON WOODS','HARBOUR CAPE','COASTAL TOWN','RIDGE MARKET']);
const DESCRIPTORS=Object.freeze(['COASTAL OVERLOOK','VILLAGE APPROACH','ARCH & VIADUCT','WOODLAND DRIVE','HARBOUR APPROACH','TOWN APPROACH - C1','HILLSIDE MARKET - C1']);
// Unique Stage 1 coastal town approach metadata (chunks -20, -21, -22).
// Kept separate from the 5-entry cyclic atlas so existing cyclic indexing
// and legacy wayfinding tests remain intact. Does NOT advertise side streets.
export const TOWN_WAYFINDING=Object.freeze({
 label:'COASTAL TOWN',
 descriptor:'TOWN APPROACH - C1',
 chunks:Object.freeze([-20,-21,-22]),
 navigableSideStreets:false
});
export const RIDGE_WAYFINDING=Object.freeze({
 label:'RIDGE MARKET',
 descriptor:'HILLSIDE MARKET - C1',
 chunks:Object.freeze([-23,-24]),
 navigableSideStreets:false
});
const W=512,H=176,COLS=2,ROWS=4;
// The first seven 512×176 cells belong to existing road/district signs.
// Original fictional generic shop names occupy ONLY the unused lower-right
// eighth cell; no atlas growth, additional images, or materials.
export const SHOP_SIGN_LABELS=Object.freeze([
 Object.freeze({label:'CAFFÈ',shopType:0,ink:'#f6e8d0',board:'#31584f'}),
 Object.freeze({label:'GELATO',shopType:0,ink:'#fff0cf',board:'#874b41'}),
 Object.freeze({label:'FORNO',shopType:0,ink:'#fff0d8',board:'#6b4e37'}),
 Object.freeze({label:'MARKET',shopType:1,ink:'#f4efda',board:'#32515b'}),
 Object.freeze({label:'PANE',shopType:1,ink:'#ffedd1',board:'#775439'}),
 Object.freeze({label:'FRUTTA',shopType:1,ink:'#faf2cf',board:'#435d3c'}),
 Object.freeze({label:'BOTTEGA',shopType:2,ink:'#f7e9cc',board:'#3a5153'}),
 Object.freeze({label:'FERRI',shopType:2,ink:'#f6e9d6',board:'#69463d'})
]);
const SHOP_CHOICES=Object.freeze([[0,1,2],[3,4,5],[6,7]].map(Object.freeze));
export function shopLabelIndex(shopType,seed){
 const list=SHOP_CHOICES[shopType];
 if(!list||!Number.isFinite(seed))return -1;
 // Storefront classifications themselves cycle every three seeds. Use the
 // quotient, rather than repeating that same modulus, to distribute variants.
 const variant=Math.floor(Math.abs(seed)/3)+Math.floor(Math.abs(seed)/1000);
 return list[variant%list.length];
}
export function shopArtworkRect(index,kind){
 if(!Number.isInteger(index)||index<0||index>=SHOP_SIGN_LABELS.length)return null;
 if(kind==='fascia')return {x:W+(index%2)*256+53,y:3*H+Math.floor(index/2)*25+3,w:150,h:19};
 if(kind==='blade')return {x:W+index*64+4,y:3*H+119,w:56,h:44};
 return null;
}
export function shopLabelAtlasUV(index,kind){
 const r=shopArtworkRect(index,kind);if(!r)return null;
 // A 1.5px internal guard plus 4px+ cell spacing isolates art even with mipmaps.
 const p=1.5;
 return [(r.x+p)/(W*COLS),1-(r.y+r.h-p)/(H*ROWS),(r.x+r.w-p)/(W*COLS),1-(r.y+p)/(H*ROWS)];
}
function drawShopArtwork(g,index,kind){
 const r=shopArtworkRect(index,kind),s=SHOP_SIGN_LABELS[index];
 g.save();g.beginPath();g.rect(r.x,r.y,r.w,r.h);g.clip();
 g.fillStyle=s.board;g.fillRect(r.x,r.y,r.w,r.h);
 g.strokeStyle=s.ink;g.lineWidth=kind==='blade'?1.2:1;
 g.strokeRect(r.x+2,r.y+2,r.w-4,r.h-4);
 g.fillStyle=s.ink;g.textAlign='center';g.textBaseline='middle';
 let size=kind==='fascia'?15:16;
 g.font=`bold ${size}px Arial,sans-serif`;
 const maxWidth=r.w-(kind==='blade'?10:18);
 while(size>9&&g.measureText(s.label).width>maxWidth){g.font=`bold ${--size}px Arial,sans-serif`;}
 g.fillText(s.label,r.x+r.w*.5,r.y+r.h*.5+.4,maxWidth);
 if(kind==='blade'){
  g.strokeStyle=s.ink;g.lineWidth=1;g.beginPath();
  g.moveTo(r.x+12,r.y+7);g.lineTo(r.x+r.w-12,r.y+7);
  g.moveTo(r.x+12,r.y+r.h-7);g.lineTo(r.x+r.w-12,r.y+r.h-7);g.stroke();
 }
 g.restore();
}
export function drawShopAtlasCell(g){
 // Global clip prevents antialiasing or an unexpectedly large font from
 // touching any of the seven original cells.
 g.save();g.beginPath();g.rect(W+3,3*H+3,W-6,H-6);g.clip();
 for(let i=0;i<SHOP_SIGN_LABELS.length;i++){drawShopArtwork(g,i,'fascia');drawShopArtwork(g,i,'blade');}
 g.restore();
}
// The fixed second coastal overlook reuses the first one's label, without
// altering other periodic copies of that scenic tile.
export function regionIndex(id){const k=((-id%18)+18)%18;return id===-15||(k>=1&&k<=2)?0:k>=3&&k<=4?1:k>=5&&k<=8?2:k>=9&&k<=12?3:4;}
export function regionEntry(id){return id===-15||[1,3,5,9,13].includes(((-id%18)+18)%18);}
export function regionAtlasUV(id){const k=TOWN_WAYFINDING.chunks.includes(id)?5:RIDGE_WAYFINDING.chunks.includes(id)?6:regionIndex(id),x=k%COLS,y=Math.floor(k/COLS);return [(x*W+3)/(W*COLS),1-((y+1)*H-3)/(H*ROWS),((x+1)*W-3)/(W*COLS),1-(y*H+3)/(H*ROWS)];}
export function createWayfindingAtlas(canvasFactory){const c=canvasFactory(W*COLS,H*ROWS);if(!c)return null;const g=c.getContext('2d');if(!g)return null;
 g.fillStyle='#16453b';g.fillRect(0,0,c.width,c.height);
 for(let k=0;k<LABELS.length;k++){g.save();g.translate(k%COLS*W,Math.floor(k/COLS)*H);g.beginPath();g.rect(3,3,W-6,H-6);g.clip();g.fillStyle='#1c5545';g.fillRect(0,0,W,H);g.strokeStyle='#e2e4cf';g.lineWidth=3;g.strokeRect(9,9,W-18,H-18);
 g.fillStyle='#ecedde';g.fillRect(25,26,65,44);g.fillStyle='#234c42';g.font='bold 29px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('C1',57.5,49);
 g.textAlign='left';g.fillStyle='#f4f1dd';g.font='bold 39px Arial,sans-serif';for(let size=38;size>=28&&g.measureText(LABELS[k]).width>314;size--)g.font=`bold ${size}px Arial,sans-serif`;
 g.fillText(LABELS[k],111,49,314);g.strokeStyle='#b7c4aa';g.lineWidth=1.5;g.beginPath();g.moveTo(26,95);g.lineTo(415,95);g.stroke();
 g.font='23px Arial,sans-serif';g.fillStyle='#dde4cf';g.fillText(DESCRIPTORS[k],27,125);
 g.strokeStyle='#f4f1dd';g.lineWidth=10;g.lineCap='square';g.lineJoin='miter';g.beginPath();g.moveTo(462,139);g.lineTo(462,42);g.moveTo(443,62);g.lineTo(462,42);g.lineTo(481,62);g.stroke();g.restore();}
 drawShopAtlasCell(g);
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;texture.name='Coastline fictional district wayfinding';return texture;}

// The first harbour's inland cliff reaches the old sign face. Fit the same
// full-size plate to the existing marine shoulder, behind its guardrail.
export function planHarbourEntrySign({z,roadX,surface,cliffEdge,plants,rocks}){
 const obstacles=[...plants.map(p=>({x:p[1],y:p[2],z:p[3],r:p[4]*.64,h:p[5]})),...rocks.map(p=>({x:p[0],y:p[1]-1.35*p[4],z:p[2],r:1.35*Math.max(p[3],p[5]),h:2.7*p[4]}))];
 for(const dz of [0,6,12,-6,18,-12])for(const o of [-11,-11.3,-10.7,-11.6]){
  const k=z+dz,x=roadX(k)+o,y=surface(x,k),cy=y+3.30,bottom=cy-.745,top=cy+.745,postZ=k-.14;
  if(!Number.isFinite(y)||Math.abs(o)-2.26<8.42||Math.min(cliffEdge(k-.4),cliffEdge(k),cliffEdge(k+.4))<Math.abs(o)+3.10)continue;
  let groundClear=Infinity;for(const zz of [k-.22,k+.03,k+.30])for(let j=0;j<=28;j++)groundClear=Math.min(groundClear,bottom-surface(x-2.26+4.52*j/28,zz));
  if(groundClear<.80)continue;
  const posts=[x-1.65,x+1.65].map(x=>({x,z:postZ,base:surface(x,postZ)-.13,top:cy+.43}));
  if(posts.some(p=>!Number.isFinite(p.base)||p.top-p.base<2.4||p.top-p.base>5.0))continue;
  if(obstacles.some(p=>posts.some(q=>Math.abs(p.x-q.x)<p.r+.13&&Math.abs(p.z-q.z)<p.r+.15)||p.x+p.r>x-2.26&&p.x-p.r<x+2.26&&Math.abs(p.z-k)<p.r+.15&&p.y+p.h>bottom-.12&&p.y<top+.10))continue;
  return {o,z:k,x,y,cy,bottom,top,posts,groundClear};
 }
 return null;
}