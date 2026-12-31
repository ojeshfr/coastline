/* Saltline motor works • Original procedural near-traffic bodywork (V213).
 * No remote assets, textures, badges or third-party meshes.
 *
 * Presentation only. Swaps the geometry/material of the three existing traffic
 * meshes (paint, trim, tails) while a car is inside the near LOD band, so there
 * is no extra draw call and no new distance boundary. cars.js, its cached Low
 * geometry, the far LOD, userData dimensions and all simulation state are never
 * written. */
import * as THREE from './vendor/three.module.js';

// w,l,r,front,rear,base,roof,track mirror DATA in cars.js (checked by QA).
// belt/tip/tail are body heights, F/A/R/E are windscreen base, roof front,
// roof rear and backlight base. wrapF/wrapR are plan-view corner sweep.
const SPEC = Object.freeze({
  gt:    {w:1.91,l:4.62,r:.345,front:-1.39,rear:1.30,base:.18,roof:1.27,track:.025,belt:.85,tip:.61,tail:.85,F:-.80,A:-.20,R:1.49,E:1.98,tumble:.83,wrapF:.107,wrapR:.075},
  apex:  {w:2.00,l:4.54,r:.345,front:-1.30,rear:1.38,base:.14,roof:1.15,track:.024,belt:.76,tip:.36,tail:.76,F:-1.05,A:-.41,R:.20,E:.95,tumble:.70,wrapF:.125,wrapR:.055},
  sedan: {w:1.83,l:4.64,r:.325,front:-1.37,rear:1.40,base:.20,roof:1.44,track:.031,belt:.90,tip:.70,tail:.92,F:-.77,A:-.17,R:.55,E:1.43,tumble:.81,wrapF:.086,wrapR:.067},
  suv:   {w:1.94,l:4.58,r:.385,front:-1.33,rear:1.43,base:.28,roof:1.64,track:.038,belt:1.02,tip:.76,tail:1.035,F:-.88,A:-.36,R:1.37,E:1.94,tumble:.86,wrapF:.105,wrapR:.075},
  van:   {w:1.96,l:4.87,r:.353,front:-1.48,rear:1.44,base:.24,roof:1.99,track:.040,belt:1.08,tip:.79,tail:1.09,F:-1.42,A:-.70,R:1.98,E:2.24,tumble:.89,wrapF:.086,wrapR:.052},
});
export const TRAFFIC_DETAIL_SPEC = SPEC;

const mix=(a,b,t)=>a+(b-a)*t, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Piecewise-linear table lookup, clamped at both ends.
const table=(pairs,t)=>{
  if(t<=pairs[0][0])return pairs[0][1];
  for(let i=1;i<pairs.length;i++){const [b,y]=pairs[i];if(t<=b){const [a,x]=pairs[i-1];return mix(x,y,(t-a)/(b-a));}}
  return pairs[pairs.length-1][1];
};
const COLORS=new Map();
const rgb=c=>{if(Array.isArray(c))return c;let v=COLORS.get(c);if(!v){const k=new THREE.Color(c);v=[k.r,k.g,k.b];COLORS.set(c,v);}return v;};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const n=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/n,a[1]/n,a[2]/n];};

// Surface response per material family: [roughness, metalness].
const mat=(color,rough,metal,lamp=0)=>({color,surf:[rough,metal],lamp});
const PAINT=mat('#f5f5f2',.24,.48), SHADE=mat('#9b9e9c',.3,.45);
const CLAD=mat('#2b3235',.72,0), GLOSS=mat('#0c1114',.2,.25), SEAL=mat('#111619',.6,0);
const HOUSING=mat('#1a2329',.12,.55), CHROME=mat('#b7c2c7',.18,1), GRILLE=mat('#0e1315',.5,.3);
const TYRE=mat('#1d2123',.93,0), GROOVE=mat('#0b0d0e',.97,0), SIDEWALL=mat('#272b2d',.82,0);
const ALLOY=mat('#b4bdc2',.3,.9), BARREL=mat('#2a3033',.55,.6), ROTOR=mat('#747b7e',.45,.85);
const CALIPER=mat('#7c3128',.5,.3), LAMP=mat('#e8f4f4',.1,.4,1), REVERSE=mat('#cfd6d8',.12,.6);
const PLATE=mat('#c9cbc3',.5,0);
const GLASS_LOW=rgb('#14212a'), GLASS_HIGH=rgb('#405564');
const glassShade=v=>mat([0,1,2].map(i=>mix(GLASS_LOW[i],GLASS_HIGH[i],clamp(v,0,1))),.115,.48);
const GLAZING=glassShade(0);
// Tint glass at shared vertex coordinates to avoid cell-by-cell bands.
function glazingColor(v){
  const h=clamp((v-.08)/.84,0,1),reflection=h*h*(3-2*h);
  return GLASS_LOW.map((base,i)=>mix(base,GLASS_HIGH[i],.11+.45*reflection));
}

class Part{
  constructor(){this.p=[];this.n=[];this.c=[];this.s=[];this.l=[];this.i=[];}
  vertex(p,n,m,color=m.color){const k=this.p.length/3;this.p.push(...p);this.n.push(...n);this.c.push(...rgb(color));this.s.push(...m.surf);this.l.push(m.lamp);return k;}
  // Grid over (u,v). Normals come from the surface function, not from face
  // averaging, so shared panel edges shade continuously. pick() may return null.
  sheet(us,vs,point,hint,pick,creaseU=[],creaseV=[],mirrorEnd=false){
    const e=1e-4;
    const normal=(u,v,su,sv,p)=>{
      const u0=creaseU.includes(u)?u:u-e,u1=creaseU.includes(u)?u+su*e:u+e;
      const v0=creaseV.includes(v)?v:v-e,v1=creaseV.includes(v)?v+sv*e:v+e;
      const du=sub(point(u1,v),point(u0,v)).map(x=>x/(u1-u0)),dv=sub(point(u,v1),point(u,v0)).map(x=>x/(v1-v0));
      const out=unit(hint(p,u,v));let n=cross(du,dv);
      if(!(Math.hypot(...n)>1e-9))return out;
      n=unit(n);return dot(n,out)<0?n.map(x=>-x):n;
    };
    for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length-1;j++){
      const m=pick((us[i]+us[i+1])/2,(vs[j]+vs[j+1])/2);if(!m)continue;
      const corners=[[us[i],vs[j],1,1],[us[i+1],vs[j],-1,1],[us[i+1],vs[j+1],-1,-1],[us[i],vs[j+1],1,-1]];
      const P=corners.map(c=>point(c[0],c[1]));
      const N=corners.map((c,k)=>normal(c[0],c[1],c[2],c[3],P[k]));
      const base=this.p.length/3;
      for(let k=0;k<4;k++)this.vertex(P[k],N[k],m,m===GLAZING?glazingColor(corners[k][1]):m.color);
      const faces=mirrorEnd&&us[i+1]<=0?[[0,1,3],[1,2,3]]:[[0,1,2],[0,2,3]];
      for(const [a,b,c] of faces){
        const g=cross(sub(P[b],P[a]),sub(P[c],P[a]));if(!(Math.hypot(...g)>1e-9))continue;
        const s=dot(g,N[a])+dot(g,N[b])+dot(g,N[c]);
        if(s<0)this.i.push(base+a,base+c,base+b);else this.i.push(base+a,base+b,base+c);
      }
    }
  }
  tube(a,b,radius,m,sides=6){
    const t=unit(sub(b,a)),u=unit(cross(t,Math.abs(t[1])>.8?[1,0,0]:[0,1,0])),v=cross(t,u);
    const ring=k=>[0,1,2].map(i=>u[i]*Math.cos(k)+v[i]*Math.sin(k));
    const steps=Array.from({length:sides+1},(_,k)=>k*2*Math.PI/sides);
    this.sheet(steps,[0,1],(k,s)=>{const r=ring(k);return [0,1,2].map(i=>mix(a[i],b[i],s)+r[i]*radius);},(p,k)=>ring(k),()=>m);
  }
  geometry(surface){
    const g=new THREE.BufferGeometry();g.setIndex(this.i);
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    if(surface){
      g.setAttribute('coastSurf',new THREE.Float32BufferAttribute(this.s,2));
      g.setAttribute('coastLamp',new THREE.Float32BufferAttribute(this.l,1));
    }
    g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
}

// Cross-body samples shared by nose, hood, screens, roof and tail: no cracks.
const U=[-1,-.93,-.86,-.66,-.56,-.3,0,.3,.56,.66,.86,.93,1];
const FRONT_V=[0,.12,.2,.38,.46,.6,.66,.84,.9,1], REAR_V=[0,.12,.2,.3,.42,.46,.6,.75,.9,1];
// Flank rows. Up to .7 they climb the side; the rest step evenly in angle round
// the shoulder, an elliptical roll of ROLL_IN by at most ROLL_UP.
const SIDE_Q=[0,.1,.28,.5,.7,.8,.9,1];
const TUCK=[[0,.93],[.1,.975],[.28,1],[.6,1],[1,.972]];
const ROLL_IN=.07, ROLL_UP=.12, CANT_IN=.07;
// Shared by side glass and screens so their seams meet vertex for vertex. Holds
// every paint/seal/glass band edge: .07/.93 screens, .45/.88 van, .08/.9 sides.
const GLASS_V=[0,.07,.08,.3,.45,.65,.8,.88,.9,.93,.97,1];
const FRONT_RECESS=[[0,.115],[.12,.055],[.3,.048],[.46,.008],[.6,.020],[.85,.060],[1,.112]];
const REAR_RECESS=[[0,.10],[.12,.04],[.3,.008],[.42,.006],[.46,.035],[.9,.040],[1,.098]];
const SIDE_GLASS={
  sedan:[[0,.07,'paint'],[.07,.47,'glass'],[.47,.525,'black'],[.525,.84,'glass'],[.84,1,'paint']],
  gt:[[0,.075,'paint'],[.075,.56,'glass'],[.56,.615,'black'],[.615,.90,'glass'],[.90,1,'paint']],
  apex:[[0,.09,'paint'],[.09,.78,'glass'],[.78,1,'paint']],
  suv:[[0,.055,'paint'],[.055,.35,'glass'],[.35,.39,'black'],[.39,.65,'glass'],[.65,.69,'black'],[.69,.90,'glass'],[.90,1,'paint']],
  van:[[0,.055,'paint'],[.055,.331,'glass'],[.331,.375,'black'],[.375,.91,'cargo'],[.91,1,'paint']],
};
const DOORS={sedan:[-.90,.14,1.05],gt:[-.85,.73],apex:[-.72,.52],suv:[-.90,.17,1.07],van:[-1.16,-.05,1.57]};
// Rear lamp clusters: inner/outer as a fraction of half width, and height band.
const TAIL={sedan:[.50,.94,.72,.86],gt:[.61,.945,.54,.805],apex:[.06,.93,.62,.69],suv:[.57,.95,.81,.945],van:[.66,.95,.68,1.015]};

function build(id){
  const d=SPEC[id],paint=new Part(),trim=new Part(),tails=new Part();
  const touring=id==='sedan'||id==='suv',cargo=id==='van',wagon=id==='gt',mirrorFascia=touring||cargo||wagon;
  const W=d.w/2,h=d.l/2,rr=d.r+.055,tall=id==='suv'||id==='van';
  const wrapF=d.wrapF+(tall?.070:.145),wrapR=d.wrapR+(tall?.050:.135);
  const zE=-h+wrapF,zR=h-wrapR;
  // ---- Shared body definition ----
  // Rounded nose/tail in plan, with a waist between the axles.
  const waist=id==='van'?.018:id==='suv'?.030:.049;
  const half=z=>{const f=clamp(Math.abs(z/h),0,1),t=clamp((z-d.front)/(d.rear-d.front),0,1);return W*(1-(z<0?.20:.16)*f**3.7)-waist*Math.sin(Math.PI*t)**2;};
  const line=z=>z<d.F?mix(d.tip,d.belt,Math.pow(clamp((z+h)/(d.F+h),0,1),.62)):z<=d.E?d.belt:mix(d.belt,d.tail,clamp((z-d.E)/(h-d.E),0,1));
  // Fender crowns rise above the hood/deck line only where an arch needs room.
  const lifts=[d.front,d.rear].map(a=>[a,Math.max(0,2*d.r+.12-line(a))]);
  const topY=z=>lifts.reduce((y,[a,k])=>y+k*Math.exp(-(((z-a)/.45)**2)),line(z));
  const bottom=z=>{const dz=Math.min(Math.abs(z-d.front),Math.abs(z-d.rear));return dz<=rr?Math.max(d.base,d.r+Math.sqrt(Math.max(0,rr*rr-dz*dz))):d.base;};
  // The roll shrinks over the arches, where the flank is only a few cm tall.
  const height=z=>Math.max(.02,topY(z)-bottom(z)),rollUp=z=>Math.min(ROLL_UP,.45*height(z));
  const edgeX=z=>half(z)*table(TUCK,1)-ROLL_IN;
  const sidePoint=(s,z,v,off=0)=>{
    const y=mix(bottom(z),topY(z),v),up=rollUp(z),k=clamp(1-(topY(z)-y)/up,0,1),c=Math.sqrt(1-k*k);
    const nx=c/ROLL_IN,ny=k/up,n=Math.hypot(nx,ny);
    // A shallow pressed concavity between wheel arches catches light on door panels.
    const span=clamp((z-(d.front+rr))/(d.rear-d.front-2*rr),0,1);
    const scallop=(tall?.021:.042)*Math.sin(Math.PI*span)**2*Math.sin(Math.PI*clamp(v/.76,0,1))**2;
    return [s*(half(z)*table(TUCK,v)-ROLL_IN*(1-c)-scallop+off*nx/n),y+off*ny/n,z];
  };
  const flank=(s,z,q,off=0)=>{const a=rollUp(z)/height(z);return sidePoint(s,z,q<=.7?(1-a)*q/.7:1-a*(1-Math.sin(clamp((q-.7)/.3,0,1)*Math.PI/2)),off);};
  const atHeight=(s,z,y,off=0)=>sidePoint(s,z,clamp((y-bottom(z))/Math.max(.02,topY(z)-bottom(z)),0,1),off);
  const hoodY=(u,z)=>{
    const a=Math.abs(u),frontT=clamp((z-zE)/(d.F-zE),0,1);
    const press=z<d.F?Math.sin(Math.PI*frontT)*((tall?.025:.043)*Math.exp(-(((a-.58)/.17)**2))-.016*(1-a*a)):0;
    return mix(line(z),topY(z),a**4)+.045*(1-a*a)+press;
  };
  // Nose (s=-1) and tail (s=+1) faces close exactly onto the side panels.
  // Their outline is the side panel's boundary polyline, with a row at each of
  // its vertices, so the corners stay closed.
  const rimAt=z=>SIDE_Q.map(q=>{const [x,y]=flank(1,z,q);return [y,x];}),noseRim=rimAt(zE),tailRim=rimAt(zR);
  const endRows=(z,rim,rows)=>[...rows,...rim.map(([y])=>(y-bottom(z))/(topY(z)-bottom(z))).filter(k=>rows.every(v=>Math.abs(v-k)>1e-4))].sort((a,b)=>a-b);
  const noseV=endRows(zE,noseRim,FRONT_V),tailV=endRows(zR,tailRim,REAR_V);
  const face=(s,u,v,off=0)=>{
    const end=s<0?zE:zR,y=mix(bottom(end),topY(end),clamp(v,0,1)),e=[table(s<0?noseRim:tailRim,y),y],wrap=s<0?wrapF:wrapR;
    const recess=table(s<0?FRONT_RECESS:REAR_RECESS,v)*(1-Math.min(1,u**4))*(tall?.72:1);
    return [u*e[0],e[1]+(hoodY(u,end)-topY(end))*v**6,s*(h-wrap*Math.pow(Math.abs(u),2.2)-recess+off)];
  };
  const vAt=(s,y)=>{const end=s<0?zE:zR;return clamp((y-bottom(end))/(topY(end)-bottom(end)),0,1);};
  // Surface decals follow the same two triangles that form each panel cell,
  // rather than approximating the smooth analytic surface above/below a chord.
  const onMesh=(us,vs,point,u,v)=>{
    const cell=(a,x)=>{const upper=a.findIndex(k=>k>=x);return upper<0?a.length-2:Math.max(0,upper-1);};
    const i=cell(us,u),j=cell(vs,v),a=clamp((u-us[i])/(us[i+1]-us[i]),0,1),b=clamp((v-vs[j])/(vs[j+1]-vs[j]),0,1);
    const p=point(us[i],vs[j]),q=point(us[i+1],vs[j]),r=point(us[i+1],vs[j+1]),t=point(us[i],vs[j+1]);
    return a>=b?p.map((x,k)=>x*(1-a)+q[k]*(a-b)+r[k]*b):p.map((x,k)=>x*(1-b)+r[k]*a+t[k]*(b-a));
  };
  const faceDetail=(s,u,v,off=0)=>{
    const sample=mirrorFascia?Math.abs(u):u;
    const p=onMesh(U,s<0?noseV:tailV,(u,v)=>face(s,u,v),sample,v);
    if(mirrorFascia&&u<0)p[0]=-p[0];
    p[2]+=s*off;
    return p;
  };

  // ---- Stations ----
  const columns=SIDE_GLASS[id];
  const zs=new Set([zE,zR,d.F,d.E,zE+.1,zE+.24,zR-.1,zR-.24]);
  for(const a of [d.front,d.rear]){for(let j=0;j<=10;j++)zs.add(a-rr*Math.cos(j*Math.PI/10));zs.add(a-rr-.002);zs.add(a+rr+.002);}
  for(const [u0,u1] of columns){zs.add(mix(d.F,d.E,u0));zs.add(mix(d.F,d.E,u1));}
  for(let j=1;j<6;j++)zs.add(mix(d.front+rr,d.rear-rr,j/6));
  const stations=[...zs].map(z=>Math.round(clamp(z,zE,zR)*1e5)/1e5).filter((z,i,a)=>a.indexOf(z)===i).sort((a,b)=>a-b);
  const creaseZ=[d.F,d.E,d.front-rr,d.front+rr,d.rear-rr,d.rear+rr];

  // ---- Lower body ----
  for(const s of [-1,1])paint.sheet(stations,SIDE_Q,(z,q)=>flank(s,z,q),()=>[s,.35,0],(z,q)=>q<.1?SHADE:PAINT,creaseZ);
  const inside=(a,b)=>stations.filter(z=>z>=a-1e-4&&z<=b+1e-4);
  const cowlF=u=>d.F-.07*(1-u*u),cowlR=u=>d.E+.04*(1-u*u);
  const hoodT=inside(zE,d.F).map(z=>clamp((z-zE)/(d.F-zE),0,1));
  const hood=(u,t,off=0)=>{const z=mix(zE,d.F,t);return [u*edgeX(z),hoodY(u,z)+off,mix(face(-1,u,1)[2],cowlF(u),t)];};
  paint.sheet(U,hoodT,hood,()=>[0,1,0],()=>PAINT);
  // Continuous bonnet panel gap; follows the stamped hood instead of floating above it.
  const hoodDetail=(u,t)=>{const p=onMesh(U,hoodT,hood,u,t);p[1]+=.005;return p;};
  const tracks=[.08,...hoodT.filter(t=>t>.08&&t<.96),.96];
  for(const side of [-1,1])trim.sheet(tracks,[0,1],(t,k)=>hoodDetail(side*(mix(.83,.91,t)+(k-.5)*.008),t),()=>[0,1,0],()=>SEAL);
  trim.sheet([-.83,-.66,-.56,-.30,0,.30,.56,.66,.83],[.075,.083],hoodDetail,()=>[0,1,0],()=>SEAL);
  const deckT=inside(d.E,zR).map(z=>clamp((z-d.E)/(zR-d.E),0,1));
  const deck=(u,t,off=0)=>{const z=mix(d.E,zR,t);return [u*edgeX(z),hoodY(u,z)+off,mix(cowlR(u),face(1,u,1)[2],t)];};
  paint.sheet(U,deckT,deck,()=>[0,1,0],()=>PAINT);
  if(!tall){
    const deckDetail=(u,t)=>{const p=onMesh(U,deckT,deck,u,t);p[1]+=.005;return p;};
    trim.sheet([-.80,-.66,-.56,-.30,0,.30,.56,.66,.80],[.13,.142],deckDetail,()=>[0,1,0],()=>SEAL);
    for(const s of [-1,1])trim.sheet([.14,...deckT.filter(t=>t>.14&&t<.98),.98],[0,1],(t,k)=>deckDetail(s*(mix(.80,.88,t)+(k-.5)*.008),t),()=>[0,1,0],()=>SEAL);
  }

  // Nose: splitter, split intakes and upper grille are cells of one surface.
  const cladding=tall?CLAD:GLOSS;
  paint.sheet(U,noseV,(u,v)=>face(-1,u,v),()=>[0,0,-1],(u,v)=>{
    const a=Math.abs(u);
    if(v<.12||(v>.2&&v<.46&&a<.56)||(v>.2&&v<.38&&a>.66&&a<.86)||(id!=='apex'&&v>.66&&v<.84&&a<(tall?.56:.3)))return null;
    return PAINT;
  },[],[.46,.6],mirrorFascia);
  trim.sheet(U,noseV,(u,v)=>face(-1,u,v),()=>[0,0,-1],(u,v)=>{
    const a=Math.abs(u);
    if(v<.12)return cladding;
    if(v>.2&&v<.46&&a<.56||v>.2&&v<.38&&a>.66&&a<.86)return GRILLE;
    if(id!=='apex'&&v>.66&&v<.84&&a<(tall?.56:.3))return GRILLE;
    return null;
  },[],[.46,.6],mirrorFascia);
  // Tail: diffuser, shadowed bumper/tailgate split, painted remainder.
  const rearCell=(u,v)=>v<.2?(tall?CLAD:GRILLE):PAINT;
  paint.sheet(U,tailV,(u,v)=>face(1,u,v),()=>[0,0,1],(u,v)=>[PAINT,SHADE].includes(rearCell(u,v))?rearCell(u,v):null,[],[.42,.46],mirrorFascia);
  trim.sheet(U,tailV,(u,v)=>face(1,u,v),()=>[0,0,1],(u,v)=>{const m=rearCell(u,v);return m===PAINT||m===SHADE?null:m;},[],[.42,.46],mirrorFascia);

  trim.sheet([-.92,-.86,-.66,-.56,-.3,0,.3,.56,.66,.86,.92],[.442,.452],(u,v)=>faceDetail(1,u,v,.004),()=>[0,0,1],()=>SEAL);

  // Panel on an end face, addressed by half-width fraction and height.
  const panel=(part,s,u0,u1,y0,y1,off,m,cols=3)=>{
    const us=Array.from({length:cols+1},(_,i)=>mix(u0,u1,i/cols));
    part.sheet(us,[0,.5,1],(u,t)=>faceDetail(s,u,vAt(s,mix(y0,y1,t)),off+.003),()=>[0,0,s],()=>m);
  };
  const faceY=(s,v)=>face(s,0,v)[1];
  // Grille slats.
  for(const t of [.29,.37])panel(trim,-1,-.54,.54,faceY(-1,t),faceY(-1,t)+.010,.006,CHROME,6);
  if(id!=='apex'&&!wagon)for(const t of [.71,.78])panel(trim,-1,tall?-.54:-.28,tall?.54:.28,faceY(-1,t),faceY(-1,t)+.009,.006,CHROME,6);
  // Segmented headlamps: housing, two projectors and a running-light blade.
  const hy=d.tip-(touring?.085:cargo?.094:.065);
  const lampHeight=(u,dy)=>{
    const k=clamp((u-.50)/.48,0,1);
    const rake=(wagon?.074:id==='sedan'?.058:tall?.019:.042)*k;
    return hy+dy*(1-.31*k)+rake;
  };
  for(const s of [-1,1]){
    // Headlamp lenses rake upward toward the fender; inset projectors and a
    // continuous DRL follow the lens curvature, all inside the existing trim batch.
    const lamp=(a,b,y0,y1,off,m,cols=5)=>{
      const us=Array.from({length:cols+1},(_,i)=>mix(a,b,i/cols));
      trim.sheet(us,[0,.5,1],(u,t)=>{
        const v=vAt(-1,lampHeight(u,mix(y0,y1,t)));
        return faceDetail(-1,s*u,v,off+.004);
      },()=>[0,0,-1],()=>m);
    };
    if(touring){
      const inner=id==='sedan'?.46:.53,projector=id==='sedan'?.62:.71;
      lamp(inner,.955,-.056,.052,.006,HOUSING);
      lamp(inner+.025,.93,-.041,.039,.009,GLOSS);
      lamp(projector-.071,projector+.071,-.026,.018,.012,CHROME,3);
      lamp(projector-.048,projector+.048,-.017,.010,.016,LAMP,3);
      lamp(inner+.031,.917,.024,.038,.013,LAMP);
    }else if(cargo){
      lamp(.55,.956,-.065,.058,.005,HOUSING);
      lamp(.575,.931,-.051,.045,.008,GLOSS);
      lamp(.613,.759,-.025,.022,.012,CHROME,3);
      lamp(.637,.727,-.017,.014,.015,LAMP,3);
      lamp(.588,.917,.027,.041,.015,LAMP);
    }else if(wagon){
      // Two compact light blades follow the swept bumper in mirrored pairs.
      lamp(.58,.968,-.047,.048,.005,HOUSING);
      lamp(.60,.943,-.033,.036,.009,GLOSS);
      lamp(.64,.713,-.020,.016,.014,CHROME,2);
      lamp(.654,.699,-.014,.010,.016,LAMP,2);
      lamp(.76,.922,.018,.033,.014,LAMP,4);
      lamp(.608,.734,.018,.032,.014,LAMP,3);
    }else{
      lamp(.51,.97,-.054,.049,.006,HOUSING);
      lamp(.55,.94,-.043,.041,.010,GLOSS);
      lamp(.60,.71,-.026,.016,.014,CHROME,2);
      lamp(.625,.685,-.018,.008,.017,LAMP,2);
      lamp(.75,.85,-.026,.016,.014,CHROME,2);
      lamp(.775,.825,-.018,.008,.017,LAMP,2);
      lamp(.555,.935,.020,.035,.015,LAMP);
      lamp(.56,.89,-.041,-.032,.013,CHROME);
    }
  }

  // ---- Greenhouse ----
  const bx=edgeX,rw=(W-.010)*.93*d.tumble+(id==='van'?0:.025);
  // Arched roof, bowed screens/pillars and a rounded cant rail.
  const arch=wagon?.026:id==='van'?.05:.08,roofEdge=t=>d.roof-arch*(2*t-1)**2-.01;
  const bow=id==='van'?.14:id==='suv'?.20:.30,rise=v=>v+bow*v*(1-v);
  // No upper clamp: the normal at v=1 samples just past it.
  const cant=v=>CANT_IN*Math.max(0,(v-.8)/.2)**2;
  const glassSide=(s,t,v,off=0)=>{
    const zb=mix(d.F,d.E,t),zt=mix(d.A,d.R,t);
    return [s*(mix(bx(zb),rw,v)+.022*Math.sin(Math.PI*v)-cant(v)+off),mix(topY(zb),roofEdge(t),rise(v)),mix(zb,zt,v)];
  };
  const glassT=inside(d.F,d.E).map(z=>clamp((z-d.F)/(d.E-d.F),0,1));
  const column=t=>columns.find(([a,b])=>t>=a-1e-4&&t<=b+1e-4)?.[2]||'paint';
  const cargoPanel=mat('#dedfda',.49,.25);
  const sideCell=(t,v)=>{
    const k=column(t);
    if(k==='cargo')return v>.30&&v<.80?cargoPanel:PAINT;
    if(k==='paint'||v>.9)return PAINT;
    if(v<.08||k==='black')return GLOSS;
    return GLAZING;
  };
  for(const s of [-1,1]){
    const point=(t,v)=>glassSide(s,t,v),out=()=>[s,.35,0];
    paint.sheet(glassT,GLASS_V,point,out,(t,v)=>{const m=sideCell(t,v);return m===PAINT||m===cargoPanel?m:null;});
    trim.sheet(glassT,GLASS_V,point,out,(t,v)=>{const m=sideCell(t,v);return m===PAINT||m===cargoPanel?null:m;});
  }
  // Curved windscreen (s=-1) and backlight (s=+1).
  const screen=(s,u,v,off=0)=>{
    const t=s<0?0:1,zb=s<0?d.F:d.E,zt=s<0?d.A:d.R,edge=Math.abs(u)**8;
    const z=mix(zb,zt,v)+s*mix(s<0?.07:.04,s<0?.04:.03,v)*(1-u*u);
    return [u*(mix(bx(zb),rw,v)+.022*Math.sin(Math.PI*v)*edge-cant(v)*u**4),mix(hoodY(u,zb),roofEdge(t)+.035*(1-u*u),rise(v)),z+s*off];
  };
  const screenCell=s=>(u,v)=>{
    const a=Math.abs(u);
    if(a>(s<0?.93:.93)||v>.97)return PAINT;
    if(a>.86||v>.93)return GLOSS;
    if(s>0&&cargo)return PAINT;
    if(v<.07)return GLOSS;
    return GLAZING;
  };
  for(const s of [-1,1]){
    const point=(u,v)=>screen(s,u,v),out=()=>[0,.5,s],cell=screenCell(s);
    paint.sheet(U,GLASS_V,point,out,(u,v)=>cell(u,v)===PAINT?PAINT:null);
    trim.sheet(U,GLASS_V,point,out,(u,v)=>{const m=cell(u,v);return m===PAINT?null:m;});
    if(s<0){
      // Two resting wipers attached directly to the windshield, not billboards.
      for(const k of [-1,1]){
        trim.sheet([0,.25,.50,.75,1],[0,1],(t,j)=>screen(-1,mix(k*.44,k*.04,t),.085+.022*t+(j-.5)*.012,.004),()=>[0,.5,-1],()=>SEAL);
      }
    }
  }
  paint.sheet(U,glassT,(u,t)=>[u*(rw-CANT_IN*u**4),roofEdge(t)+.035*(1-u*u),mix(d.A,d.R,t)+mix(-.04,.03,t)*(1-u*u)],()=>[0,1,0],()=>PAINT);

  // ---- Shut lines, handles, rocker ----
  for(const s of [-1,1]){
    for(const z of DOORS[id])trim.sheet([z-.006,z+.006],[.12,.28,.5,.7,.8,.9,.99],(zz,q)=>flank(s,zz,q,.004),()=>[s,.35,0],()=>SEAL);
    for(const z of DOORS[id].slice(1)){
      const at=z-.17,y=topY(at)-.095;
      trim.tube(atHeight(s,at-.07,y,.006),atHeight(s,at+.07,y,.006),.012,GLOSS,5);
      trim.tube(atHeight(s,at-.06,y+.012,.014),atHeight(s,at+.06,y+.012,.014),.008,tall?CLAD:CHROME,5);
    }
    const z0=d.front+rr+.02,z1=d.rear-rr-.02;
    trim.sheet([z0,mix(z0,z1,.5),z1],[0,1],(z,t)=>sidePoint(s,z,mix(0,tall?.14:.08,t),.006),()=>[s,-.3,0],()=>cladding);
  }

  // ---- Wheel arches and liners ----
  const theta=Array.from({length:11},(_,j)=>j*Math.PI/10),flare=tall?.060:.034;
  for(const s of [-1,1])for(const a of [d.front,d.rear]){
    const outer=(t,radius,off)=>{
      const y=d.r+radius*Math.sin(t),z=a-radius*Math.cos(t);
      const skin=q=>onMesh(stations,SIDE_Q,(z,q)=>flank(s,z,q),z,q);
      // Solve on the rendered flank at this exact height before offsetting the
      // moulded arch lip. Avoid intersecting the coarser underlying panel chords.
      let lo=0,hi=1;
      for(let j=0;j<13;j++){const mid=(lo+hi)*.5;if(skin(mid)[1]<y)lo=mid;else hi=mid;}
      const p=skin((lo+hi)*.5);
      return [p[0]+s*off,y,z];
    };
    (tall?trim:paint).sheet(theta,[0,1],(t,k)=>outer(t,rr+k*flare,mix(.021,.012,k)),()=>[s,0,0],()=>tall?CLAD:PAINT);
    trim.sheet(theta,[0,1],(t,k)=>{const p=outer(t,rr,.021);p[0]=mix(p[0],s*W*.62,k);return p;},t=>{return [0,d.r-t[1],a-t[2]];},()=>SEAL);
    trim.sheet(theta,[0,1],(t,k)=>[s*W*.62,d.r+rr*k*Math.sin(t),a-rr*k*Math.cos(t)],()=>[s,0,0],()=>GROOVE);
  }
  for(const [z0,z1,x] of [[zE,d.front-rr,.86],[d.front-rr,d.front+rr,.62],[d.front+rr,d.rear-rr,.86],[d.rear-rr,d.rear+rr,.62],[d.rear+rr,zR,.86]])
    trim.sheet([-x,x],[z0,mix(z0,z1,.5),z1],(k,z)=>[k*half(z),d.base+.03,z],()=>[0,-1,0],()=>SEAL);

  // ---- Wheels ----
  const R=d.r,th=R*.67,track=W-R*.335-d.track,rim=R*({apex:.72,gt:.70,sedan:.66,suv:.62,van:.60})[id];
  const compactRim=touring||cargo;
  const rimSteps=compactRim?20:24;
  const around=Array.from({length:rimSteps+1},(_,j)=>compactRim?j*Math.PI/10:j*Math.PI/12);
  for(const s of [-1,1])for(const a of [d.front,d.rear]){
    const pt=(x,radius,t)=>[s*(track+x),R+radius*Math.sin(t),a+radius*Math.cos(t)];
    // Revolve an (axial, radius) profile; normals point out of the tyre section.
    const revolve=(profile,m)=>{
      for(let k=0;k<profile.length-1;k++){
        const [x0,r0]=profile[k],[x1,r1]=profile[k+1];
        trim.sheet(around,[0,1],(t,q)=>pt(mix(x0,x1,q),mix(r0,r1,q),t),
          (p,t)=>[-s*(r1-r0),(x1-x0)*Math.sin(t),(x1-x0)*Math.cos(t)],()=>Array.isArray(m)?m[k]:m);
      }
    };
    const o=th/2;
    revolve([[-o,R*.78],[-o,R*.93],[-th*.36,R],[-th*.14,R],[-th*.08,R*.978],[th*.08,R*.978],[th*.14,R],[th*.36,R],[o,R*.93],[o+.005,R*.83],[o-.004,rim]],
      [SIDEWALL,TYRE,TYRE,GROOVE,GROOVE,GROOVE,TYRE,TYRE,SIDEWALL,SIDEWALL]);
    revolve([[o-.004,rim],[o+.006,rim*.93],[o-.012,rim*.86]],ALLOY);
    revolve([[o-.012,rim*.86],[o-.060,rim*.82],[o-.060,.012]],BARREL);
    revolve([[o-.050,rim*.70],[o-.050,rim*.22]],ROTOR);
    trim.sheet([.55,.85,1.15,1.45].map(k=>k*Math.PI/2),[0,1],(t,k)=>pt(o-.040,mix(rim*.48,rim*.76,k),t),()=>[s,0,0],()=>CALIPER);
    const spokes=id==='suv'?6:id==='van'?8:id==='sedan'?7:5,twin=id==='apex'||id==='gt';
    for(let j=0;j<spokes;j++)for(const lean of twin?[-.17,.17]:[0]){
      const t=j*2*Math.PI/spokes+lean,wide=id==='van'?.24:twin?.085:.14;
      const spoke=(q,k,depth=0)=>pt(o-.014+.008*k-depth,mix(rim*.20,rim*.875,k),t+q*wide*mix(1,.55,k)-lean*.45*k);
      trim.sheet([-1,1],[0,1],(q,k)=>spoke(q,k),()=>[s,0,0],()=>ALLOY);
      for(const q of [-1,1])trim.sheet([0,1],[0,1],(k,z)=>spoke(q,k,z*.022),()=>[0,Math.sin(t+q*1.57),Math.cos(t+q*1.57)],()=>BARREL);
    }
    revolve([[o-.012,rim*.25],[o+.002,rim*.16],[o+.004,.004]],ALLOY);
  }

  // ---- Mirrors ----
  for(const s of [-1,1]){
    // Mirror tips stay at the V212 width although the flank moved inward.
    const c=[s*(W+(id==='van'?.043:.056)),topY(d.F)+.085,d.F+.17],lat=[-1.57,-1.05,-.5,0,.5,1.05,1.57];
    const lon=Array.from({length:11},(_,j)=>j*Math.PI/5);
    const shell=(t,f)=>[c[0]+.086*Math.cos(f)*Math.cos(t),c[1]+.056*Math.sin(f),c[2]+.062*Math.cos(f)*Math.sin(t)];
    const out=p=>sub(p,c),mirrorFace=(t,f)=>Math.sin(t)>.7&&Math.abs(f)<.8;
    paint.sheet(lon,lat,shell,out,(t,f)=>mirrorFace(t,f)?null:PAINT);
    trim.sheet(lon,lat,shell,out,(t,f)=>mirrorFace(t,f)?glassShade(.85):null);
    trim.tube([s*bx(d.F)*.97,topY(d.F)+.015,d.F+.15],[c[0]-s*.05,c[1]-.025,c[2]],.028,GLOSS,6);
  }

  // ---- Tail lamps (tails mesh follows the brake material), plate, aero ----
  const [tu0,tu1,ty0,ty1]=TAIL[id],mid=mix(ty0,ty1,.45);
  const tailFace=(u,y,off)=>{const slope=clamp((Math.abs(u)-tu0)/(tu1-tu0),0,1);return faceDetail(1,u,vAt(1,y+(tall?0:.023*slope)),off+.004);};
  const TAIL_LENS=mat('#a52a22',1,0),TAIL_LED=mat('#ff5140',1,0);
  const pod=(s,u0,u1,y0,y1)=>{
    const a=s<0?-u1:u0,b=s<0?-u0:u1;
    const strip=(lo,hi,d0,d1,m)=>{
      const us=Array.from({length:6},(_,i)=>mix(a,b,i/5));
      tails.sheet(us,[0,.5,1],(u,t)=>{
        return tailFace(u,mix(mix(y0,y1,lo),mix(y0,y1,hi),t),mix(d0,d1,t));
      },()=>[0,0,1],()=>m);
    };
    strip(0,1,.014,.019,TAIL_LENS);
    strip(.58,.84,.021,.021,TAIL_LED);
    const corners=[[a,y0],[b,y0],[b,y1],[a,y1],[a,y0]],centre=face(1,(a+b)/2,vAt(1,(y0+y1)/2),.01);
    tails.sheet([0,1,2,3,4],[0,1],(k,t)=>{
      const i=Math.min(3,Math.floor(k)),f=k-i,u=mix(corners[i][0],corners[i+1][0],f),y=mix(corners[i][1],corners[i+1][1],f);
      return tailFace(u,y,mix(.002,.019,t));
    },p=>sub(p,centre),()=>mat('#8e241f',1,0),[0,1,2,3,4]);
  };
  for(const s of [-1,1]){
    const tailPanel=(u0,u1,y0,y1,off,m)=>{
      const us=Array.from({length:7},(_,i)=>s*mix(u0,u1,i/6));
      trim.sheet(us,[0,.5,1],(u,t)=>tailFace(u,mix(y0,y1,t),off),()=>[0,0,1],()=>m);
    };
    tailPanel(tu0-.022,tu1+.018,ty0-.014,ty1+.014,.007,HOUSING);
    pod(s,tu0,tu1,mid+.008,ty1);
    if(id==='apex')continue;
    if(wagon){
      // Lower outboard brake element and separate inboard reverse inset.
      pod(s,mix(tu0,tu1,.62),tu1,ty0,mid-.012);
      tailPanel(tu0,mix(tu0,tu1,.42),ty0+.018,mid-.018,.016,REVERSE);
      continue;
    }
    pod(s,mix(tu0,tu1,.32),mirrorFascia?mix(tu0,tu1,.61):tu1,ty0,mid-.008);
    tailPanel(tu0,mix(tu0,tu1,.28),ty0,mid-.008,.016,REVERSE);
  }
  // High-mounted stop lamp.
  tails.sheet([-.22,0,.22],[.945,.975],(u,v)=>screen(1,u,v,.012),()=>[0,.5,1],()=>mat('#ff4b37',1,0));
  const py=id==='apex'?.47:mix(d.base,d.tail,tall?.50:.56);
  panel(trim,1,-.27,.27,py-.072,py+.072,.006,GLOSS,4);
  panel(trim,1,-.23,.23,py-.056,py+.056,.012,PLATE,4);
  panel(trim,-1,-.23,.23,faceY(-1,.5)-.030,faceY(-1,.5)+.050,.012,PLATE,4);
  // Original fictional registration ink; narrow dark strokes are legible as
  // a number plate at driving distance without claiming any real plate identity.
  const glyphs=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001'];
  const stamp=(end,y,scale)=>{
    for(let i=0;i<glyphs.length;i++)for(let r=0;r<5;r++)for(let c=0;c<3;c++){
      if(glyphs[i][r*3+c]!=='1')continue;
      const u=end*(i*4+c-9.5)*.019,y0=y+(2-r)*scale;
      const lo=u-.0098,hi=u+.0098;
      trim.sheet([lo,hi],[0,1],(u,t)=>faceDetail(end,u,vAt(end,y0+mix(-.48,.48,t)*scale),.022),()=>[0,0,end],()=>SEAL);
    }
  };
  stamp(1,py,.015);stamp(-1,faceY(-1,.5)+.01,.011);
  if(id!=='van')for(const s of [-1,1]){
    const y=d.base+.055,p=faceDetail(1,s*.68,vAt(1,y),0),x=p[0],z=p[2];
    trim.tube([x,y,z-.105],[x,y,z+.022],.042,CHROME,10);
    trim.sheet(around,[0,1],(t,k)=>[x+.034*k*Math.cos(t),y+.034*k*Math.sin(t),z+.020],()=>[0,0,1],()=>GROOVE);
  }
  if(id==='suv'||id==='gt')trim.tube(screen(1,-.08,.10,.016),screen(1,.46,.19,.016),.009,CLAD,5);
  if(cargo){
    trim.sheet([-.008,.008],[.20,.42,.46,.75,1],(u,v)=>faceDetail(1,u,v,.005),()=>[0,0,1],()=>SEAL);
    const onDoor=(u,v)=>onMesh(U,GLASS_V,(a,b)=>screen(1,a,b),u,v);
    trim.sheet([-.006,.006],[0,.08,.30,.45,.65,.80,.93],(u,v)=>{
      const p=onDoor(u,v);p[2]+=.005;return p;
    },()=>[0,.4,1],()=>SEAL);
  }
  if(id==='suv')for(const s of [-1,1]){
    const x=s*(rw-CANT_IN)*.84,y=d.roof+.032;
    trim.tube([x,y,d.A+.12],[x,y,d.R-.12],.018,ALLOY,6);
    for(const z of [d.A+.2,d.R-.2])trim.tube([x,roofEdge((z-d.A)/(d.R-d.A))+.035*(1-.84**2)-.012,z],[x,y,z],.020,CLAD,5);
  }
  const blink=(s,end)=>{
    const u=s*(end<0?(cargo?.835:touring?.817:.80):mix(tu0,tu1,.80));
    const y=end<0?(mirrorFascia?lampHeight(Math.abs(u),-.025):hy+(.024*(tall?.45:1))):mix(ty0,ty1,mirrorFascia?.22:.30);
    const at=u=>end<0?faceDetail(-1,u,vAt(-1,y),mirrorFascia?.021:.035):tailFace(u,y,mirrorFascia?.018:.039);
    const p=at(u),a=at(u-.013),b=at(u+.013);
    return {x:p[0],y:p[1],z:p[2],yaw:-Math.atan2(b[2]-a[2],b[0]-a[0])};
  };
  return {paint:paint.geometry(false),trim:trim.geometry(true),tails:tails.geometry(false),blink:[blink(-1,-1),blink(1,-1),blink(-1,1),blink(1,1)]};
}

const geometries=new Map(),paints=new WeakMap(),trims=new WeakMap(),states=new WeakMap();
export function trafficDetailGeometry(id){
  if(!SPEC[id])return null;
  let g=geometries.get(id);if(!g){g=build(id);geometries.set(id,g);}
  return g;
}
// Glossier sibling of the shared paint material; one per traffic colour.
export function trafficDetailIndicatorPose(id,side,end){
  return trafficDetailGeometry(id)?.blink[(end>0?2:0)+(side>0?1:0)]||null;
}
function detailPaint(source){
  let m=paints.get(source);
  if(!m){
    m=new THREE.MeshPhysicalMaterial({
      color:source.color.clone(), vertexColors:true,
      metalness:.46, roughness:.21, clearcoat:.92, clearcoatRoughness:.13,
    });
    paints.set(source,m);
  }
  return m;
}
// V213 already authored surface families per vertex. Apply their real roughness
// and metalness only to the detailed trim material; retain the source lamp uniform.
function detailTrim(source){
  let m=trims.get(source);
  if(!m){
    m=source.clone();
    m.onBeforeCompile=(shader,renderer)=>{
      source.onBeforeCompile.call(m,shader,renderer);
      shader.vertexShader='attribute vec2 coastSurf; varying vec2 vCoastSurf;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCoastSurf=coastSurf;');
      shader.fragmentShader='varying vec2 vCoastSurf;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=clamp(vCoastSurf.x,.045,1.0);')
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor=clamp(vCoastSurf.y,0.0,1.0);');
    };
    m.customProgramCacheKey=()=> 'coast-traffic-detail-surface-v222-r180';
    trims.set(source,m);
  }
  return m;
}
/** Call after setTrafficVisualDistance. `wanted` is the graphics tier and `far`
 * the actor's LOD state. Returns true when the car's appearance changed. */
export function applyTrafficDetail(model,wanted,far){
  const on=!!wanted&&!far;
  let state=states.get(model);
  if(!state){
    if(!on||!SPEC[model.userData?.typeId])return false;
    const paint=model.getObjectByName('paint'),trim=model.getObjectByName('trim'),tails=model.userData.tailLights;
    if(!paint||!trim||!tails)return false;
    state={on:false,paint,trim,tails,base:{paint:paint.geometry,trim:trim.geometry,tails:tails.geometry,paintMaterial:paint.material,trimMaterial:trim.material}};
    states.set(model,state);
  }
  if(on===state.on)return false;
  const {paint,trim,tails,base}=state;
  if(on){
    const g=trafficDetailGeometry(model.userData.typeId);
    paint.geometry=g.paint;trim.geometry=g.trim;tails.geometry=g.tails;
    paint.material=detailPaint(base.paintMaterial);trim.material=detailTrim(base.trimMaterial);
  }else{
    paint.material=base.paintMaterial;trim.material=base.trimMaterial;tails.geometry=base.tails;
    // When far, cars.js has already installed its own distant geometry.
    if(!far){paint.geometry=base.paint;trim.geometry=base.trim;}
  }
  state.on=on;return true;
}
