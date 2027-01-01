// Original procedural spruce silhouettes. R = branch value, G = deposited snow,
// B = bark. Run once in a browser canvas, no runtime generation or imported imagery.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({headless:true,executablePath:process.env.COASTLINE_BROWSER_PATH});
try{
 const p=await browser.newPage();
 const image=await p.evaluate(()=>{
  const c=document.createElement('canvas');c.width=1024;c.height=1024;
  const g=c.getContext('2d');g.lineCap='round';
  let state=0x147e4;
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  const paint=(shade,snow=0,bark=0)=>'rgb('+Math.round(shade*255)+','+Math.round(snow*255)+','+Math.round(bark*255)+')';
  const line=(x,y,X,Y,w,col)=>{
   g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.lineWidth=w;g.strokeStyle=col;g.stroke();
  };
  for(let i=0;i<2;i++){
   g.save();g.translate(512*i,0);g.beginPath();g.rect(4,4,504,1016);g.clip();
   const axis=y=>256+(i?18:-23)*(1-y/1024)+2.9*Math.sin(.009*y);
   const base=i?870:835;
   for(let y=20;y<1017;y+=4){
    const w=1+22*(y/1024)**1.2;
    line(axis(y),y,axis(y+4),y+4,w,paint(.24+rand()*.12,0,1));
    line(axis(y)-w*.26,y,axis(y+4)-w*.26,y+4,w*.19,paint(.37+rand()*.43,0,1));
   }
   // Successive tiers overlap, darker deep in the crown. Keep asymmetry in
   // the runs of live tips and let a few old limbs show through the base.
   const tiers=i?41:30;
   for(let n=tiers;n>=0;n--){
    const t=n/tiers,y0=22+t*(base-22),width=8+(i?177:194)*Math.pow(t,.83);
    for(let branch=0;branch<7;branch++){
     if(n>2&&rand()<.16)continue;
     const a=(branch+.67*rand())*Math.PI*2/7+2.4*n,side=Math.cos(a)<0?-1:1;
     const length=width*(.54+.57*rand())*(.14+Math.abs(Math.cos(a))*.86);
     const sx=axis(y0),sy=y0+(rand()-.5)*72*Math.sqrt(t),fall=(.067+rand()*.44)*width-4;
     const b=(.46+.24*rand()+.19*Math.sin(a))*(1-.26*t);
     const tip=rand()*.24-.145;
     const at=f=>[sx+side*length*f,sy+fall*(1.4*f-.4*f*f)-tip*width*f**5];
     const steps=6+Math.floor(width*.103);
     for(let j=0;j<steps;j++){
      const f=j/steps,[x,y]=at(f),[X,Y]=at(f+1/steps);
      line(x,y,X,Y,(1-f)*3.9+1,paint(b*.53,0,1));
      for(let k=0;k<3;k++){
       const size=(6+(.096+.12*rand())*width)*(1-f*.45),up=k===2;
       const dx=side*(.36+.51*rand())*size,dy=size*(up?-.23-rand()*.48:.4+.76*rand());
       const z=b*(up?1:.6)*(.84+rand()*.37)*(.68+.36*f);
       line(x,y,x+dx,y+dy,size*.17,paint(z,z*.19));
       for(let l=0;l<14;l++){
        const m=l/14,u=x+dx*m,v=y+dy*m,sz=(.12+.34*rand())*(1.16-m*.55)*size;
        const angle=(rand()-.5)*1.96+Math.atan2(dy,Math.abs(dx));
        line(u,v,u+side*sz*Math.cos(angle),v+sz*Math.sin(angle),1.1+rand()*1.55,paint(z*(.72+.46*rand()),z*(up?1.24:.62)*rand()));
       }
       if(up&&rand()>.08){
        const value=Math.min(1,z*(.66+.52*rand())+.03+f*.15);
        for(let m=0;m<5;m++){
         const q=m*.18,u=x+dx*q,v=y+dy*q;
         line(u,v,u+dx*.26,v+dy*.22,size*(.137+.23*rand())+.55,paint(z*(.98+rand()*.23),value*(.84+.22*rand())));
        }
       }
      }
     }
    }
   }
   g.restore();
  }
  return c.toDataURL('image/webp',.90).split(',')[1];
 });
 fs.writeFileSync('docs/assets/alpine-firs.webp',Buffer.from(image,'base64'));
}finally{await browser.close()}
