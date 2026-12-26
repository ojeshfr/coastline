"""Measure the existing licensed packed chip asset on real-scale branch/C1 coordinates.
No render/driver FPS claim; no external requests. Requires numpy and Pillow.
"""
from pathlib import Path
from PIL import Image
import numpy as np,json,hashlib
file=Path(__file__).parent/'docs/assets/environment/strada-chip.png'
assert hashlib.sha256(file.read_bytes()).hexdigest()=='2f63f9f55971623bfcadf13e2659e5fe627681385f0614b4220077d8731780a4'
image=np.asarray(Image.open(file).convert('RGBA'),float)/255
rng=np.random.default_rng(179);n=25000
sites={'branch':(rng.uniform(-6865,-6575,n),rng.uniform(-3.,3.,n)),'C1':(rng.uniform(-3000,100,n),rng.uniform(-6.8,6.8,n))}
def coord(z,l,old,site):
    x=25*np.sin(z/158)+10*np.sin(z/73)+65*np.sin(z/530)
    if site=='branch':
        u=(-6552-z)/336;x+=5.25+9.375*(1-np.cos(2*np.pi*u))
        slope=25/158*np.cos(z/158)+10/73*np.cos(z/73)+65/530*np.cos(z/530)-18.75*np.pi/336*np.sin(2*np.pi*u)
        metric=np.sqrt(1+slope*slope);xx=x+l/metric;zz=z-l*slope/metric
        oldo=(.08+(l+3.25)/6.5*.14-.5)*15
    else: xx=x+l;zz=z;oldo=l
    if old:return np.stack([oldo*.359,zz*.359],-1),np.stack([oldo*.129+.418,zz*.166+.418],-1)
    return np.stack([.8*xx-.6*zz,.6*xx+.8*zz],-1)*.359,np.stack([.8*xx+.6*zz,-.6*xx+.8*zz],-1)*[.129,.166]+.418
def sample(m,uv):
    h,w,_=m.shape;xy=(uv%1)*[w,h]-.5;xy[:,1]=h-1-xy[:,1] # GL flipY
    ij=np.floor(xy).astype(int);a,b=(xy-ij).T;x,y=ij.T;a,b=a[:,None],b[:,None]
    return m[y%h,x%w]*(1-a)*(1-b)+m[y%h,(x+1)%w]*a*(1-b)+m[(y+1)%h,x%w]*(1-a)*b+m[(y+1)%h,(x+1)%w]*a*b
def signal(m,z,l,old,site):
    ua,ub=coord(z,l,old,site);a,b=sample(m,ua),sample(m,ub)
    lum=(a[:,2]-.476)*.62+(b[:,2]-.476)*.38
    av=(a[:,:2]-.5)*2;bv=(b[:,:2]-.5)*2
    if not old:
        av=av@np.array([[.8,-.6],[.6,.8]])
        bv=bv@np.array([[.8,.6],[-.6,.8]])
    d=av*.72+bv*.38
    return lum,np.linalg.norm(np.clip(d,-.45,.45)*.42,axis=1)
out=[]
for size in (64,128,256):
    factor=1024//size;m=image.reshape(size,factor,size,factor,4).mean((1,3))
    for site,(z,l) in sites.items():
        old,oldN=signal(m,z,l,True,site);new,newN=signal(m,z,l,False,site)
        rows={}
        for before,a in ((True,old),(False,new)):
            lateral=[np.corrcoef(a,signal(m,z,l+d,before,site)[0])[0,1] for d in (.03,.06,.10,.20)]
            longitudinal=[np.corrcoef(a,signal(m,z+d,l,before,site)[0])[0,1] for d in (2.785515,6.024,12,48)]
            rows['old' if before else 'new']={'across_corr':lateral,'along_corr':longitudinal}
        assert abs(old.mean()-new.mean())*.52<.003 # actual maximum albedo multiplier drift (<0.3%)
        ratio=new.std()/old.std();assert .95<ratio<1.05
        assert rows['old']['along_corr'][0]>.52
        assert max(abs(x) for x in rows['new']['along_corr'])<.15
        if site=='branch':assert rows['old']['across_corr'][2]-rows['new']['across_corr'][2]>.16
        normalRatio=np.quantile(newN,.95)/np.quantile(oldN,.95)
        assert .88<normalRatio<1.12,normalRatio
        out.append(dict(site=site,mip=size,stdevRatio=ratio,meanDelta=float(new.mean()-old.mean()),normalP95Ratio=normalRatio,**rows))
print(json.dumps(dict(ok=True,sampledPositions=n*2,mipResults=out),indent=2))
