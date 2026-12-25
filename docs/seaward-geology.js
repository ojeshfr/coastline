// Original High-only seaward cliff shaping and harbour space reservation.
const smooth=(a,b,n)=>{const t=Math.max(0,Math.min(1,(n-a)/(b-a)));return t*t*(3-2*t);};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Only the three inner exposed escarpment cross-sections can change:
// plateau at t=0, lower toe t>=5.55, shoreline, road and bridge stay exact.
export function seawardRelief(base,o,z,{edge,bridge,roadY,water,guard=1}){
 const t=-o-edge;
 if(t<=.24||t>=5.54||bridge>.16||base<=water+.30)return base;
 const envelope=smooth(.24,1.20,t)*(1-smooth(4.35,5.54,t))*(1-smooth(.01,.16,bridge))*guard;
 const u=t/5.6,phase=z*.036;
 // Fractured courses have varying exposure, thickness, slope and ledges.
 // Their contours drift gradually alongshore with two unrelated wavelengths.
 const q=clamp(u+.112*Math.sin(phase+u*2.16)+.047*Math.sin(z*.105-u*6.2)+.028*Math.sin(z*.24+u*9.3),0,1);
 const bed=.29*smooth(.08,.30,q)+.37*smooth(.34,.64,q)+.34*smooth(.67,.98,q);
 const broad=smooth(0,1,u);
 const span=clamp(roadY-water-1,6,22);
 const narrow=.48*Math.sin(z*.19+t*.91)+.24*Math.sin(z*.39-t*1.4);
 const relief=clamp((broad-bed)*span*.78+narrow,-3.1,3.1)*envelope;
 return Math.max(water+.30,base+relief);
}
// Differential erosion makes strong beds stand out over weaker beds. This
// source redistributes the existing actual cross-section vertices, not a new material.
// A resistant ledge and a lower erosion bench occupy the original dry face.
const mix=(a,b,t)=>a+(b-a)*t;
const plainStations=[0,1.55,3,4.4,5.6];
export function planSeawardBeds(z,top,toe,{bridge,guard=1}){
 const span=Math.max(0,top-toe);
 // Deep inlet and protected anchor zones blend back to the original profile;
 // short soil slopes should not be turned into artificial rock stairs.
 const strength=guard*(1-smooth(0,.008,bridge))*smooth(4.5,11.5,span);
 // Slowly changing resistant courses + narrower joint-controlled erosion
 // columns. All offsets stay ordered and within the old plateau/toe span.
 const joint=Math.tanh(2.3*Math.sin(z*.126+.91*Math.sin(z*.027+1.2)+.35*Math.sin(z*.047-.8)));
 const rough=.61*Math.sin(z*.317+1.1)+.27*Math.sin(z*.583-.7)+.12*Math.sin(z*.77+1.9);
 const roll=.62*Math.sin(z*.043+.9)+.38*Math.sin(z*.108-.25);
 const xs=[0,.97+.25*joint+.10*rough,2.67+.38*joint+.17*rough,4.04+.26*joint-.11*rough,5.6];
 const stations=xs.map((t,i)=>mix(plainStations[i],t,strength));
 const depth=Math.max(span,4.5);
 const q1=.36+.078*roll+.037*joint,q2=q1+(.15+.11*(.5+.5*Math.sin(z*.151+.4)))*(xs[2]-xs[1])/depth;
 const q3=1-(.21+.12*(.5+.5*rough))*(5.6-xs[3])/depth;
 const fractions=[0,q1,q2,q3,1];
 return {stations,fractions,top,toe,span,strength};
}
export function layeredSeawardHeight(previous,t,profile){
 const {stations,fractions,top,span,strength}=profile;
 if(strength<=0||t<=0||t>=5.6)return previous;
 let i=0;while(i<stations.length-2&&t>stations[i+1])i++;
 const u=clamp((t-stations[i])/(stations[i+1]-stations[i]),0,1);
 const target=top-span*mix(fractions[i],fractions[i+1],u);
 // Exact analytic endpoints; entire plateau and lower toe lie outside this
 // envelope. Monotone bed fractions cannot overhang or fold the heightfield.
 const fade=smooth(0,.36,t)*(1-smooth(5.28,5.6,t));
 return mix(previous,target,strength*fade);
}

// A UV offset in metres across the actual cliff profile (t grows seaward)
// gives the low-angle beds a non-degenerate projection without blending
// disparate UVs per triangle. Both the extra coverage and offset are zero
// on the old outer toe/beach, and all new coverage stops at the plateau.
export function seawardBedMaterial(t,strength,mask){
 if(t<-.00001||t>=5.59999||strength<=0)return [0,0];
 const k=clamp(t,0,5.6);
 return [mask*strength*smooth(.24,.72,k)*(1-smooth(4.72,5.55,k)),.196*(5.6-k)*strength];
}

export function seawardTag(o,z,{edge,bridge}){
 const t=-o-edge;
 if(t<=0||t>7.2||bridge>.16)return [0,0];
 const mask=smooth(0,.72,t)*(1-smooth(5.60,7.20,t))*(1-smooth(.01,.16,bridge));
 const moss=clamp(.16+.14*Math.sin(z*.048+t*.71)+.09*Math.sin(z*.11-t*.64)+.20*(1-smooth(.8,3.7,t)),.04,.57);
 return [mask,moss];
}
export function harbourReserve(x,z,landingX){
 // Actual existing T pier from x-31.3 to x+.5, main deck y=water+.77,
 // landing centered z ±1.36, fixed three moorings and detailed yacht berth.
 // The generous rectangle includes the full sailing rig / shore approach.
 return {minX:x-41,maxX:Math.max(x+.5,landingX??x+.5)+2.2,minZ:z-17,maxZ:z+17};
}
export function overlapsReserve(r,x0,x1,z0,z1){
 return !!r&&x0<r.maxX&&x1>r.minX&&z0<r.maxZ&&z1>r.minZ;
}
// Sea stack is generated using radius .76..1.20, taper max 1.16 and
// lateral skew <=.17; with the cap, its entire X/Z box fits this envelope.
export function stackEnvelope(x,z,sx,sz){
 return {minX:x-sx*1.62,maxX:x+sx*1.62,minZ:z-sz*1.62,maxZ:z+sz*1.62};
}
export function planHarbourStack(reserve,x,z,sx,sz,tileStart,roadX,cliffEdge){
 const clear=(a,b)=>{const q=stackEnvelope(a,b,sx,sz);return !overlapsReserve(reserve,q.minX,q.maxX,q.minZ,q.maxZ);};
 if(!reserve||clear(x,z))return {x,z};
 const offshore=roadX(z)-cliffEdge(z)-x;
 const left=reserve.minZ-sz*1.62-4,right=reserve.maxZ+sz*1.62+4;
 const options=z<(reserve.minZ+reserve.maxZ)*.5?[left,right]:[right,left];
 for(const zz of options){
   const xx=roadX(zz)-cliffEdge(zz)-offshore;
   if(zz-sz*1.62<tileStart+7||zz+sz*1.62>tileStart+192-7||!clear(xx,zz))continue;
   return {x:xx,z:zz};
 }
 // Preserve the actual working dock if there is no safe local outcrop.
 return null;
}
