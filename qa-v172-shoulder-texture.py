"""Actual project mineral map contrast and mip behaviour; no game render.
Uses numpy and Pillow, existing pinned CC0 texture bytes only.
"""
from pathlib import Path
import numpy as np,json
from PIL import Image
root=Path(__file__).parent/'docs/assets/environment'
img=np.asarray(Image.open(root/'coast-mineral-color.webp').convert('RGB'),float)/255
src=np.where(img<=.04045,img/12.92,((img+.055)/1.055)**2.4)
normal=np.asarray(Image.open(root/'coast-mineral-normal.webp').convert('RGB'),float)/127.5-1
assert src.shape==(768,768,3) and normal.shape==src.shape
mean=src.mean((0,1))
assert np.max(np.abs(mean-[.1505,.1080,.0622]))<.0001
rgb_w=np.array([.2126,.7152,.0722]); assert abs(mean@rgb_w-.1137)<.001
def sample(im,uv):
    h,w,_=im.shape
    xy=(uv%1)*np.array([w,h])-.5
    ij=np.floor(xy).astype(int); a,b=(xy-ij).T;x,y=ij.T;a,b=a[:,None],b[:,None]
    return (im[y%h,x%w]*(1-a)*(1-b)+im[y%h,(x+1)%w]*a*(1-b)+
            im[(y+1)%h,x%w]*(1-a)*b+im[(y+1)%h,(x+1)%w]*a*b)
def coordinates(z,d):
    u=(-6552-z)/336
    center=25*np.sin(z/158)+10*np.sin(z/73)+65*np.sin(z/530)+5.25+9.375*(1-np.cos(2*np.pi*u))
    slope=25/158*np.cos(z/158)+10/73*np.cos(z/73)+65/530*np.cos(z/530)-np.pi*18.75/336*np.sin(2*np.pi*u)
    n=np.sqrt(1+slope*slope)
    x=center+d/n;wz=z-d*slope/n
    return np.stack([(.838670568*x-.544639035*wz)/3.2,(.544639035*x+.838670568*wz)/3.2],-1)
rng=np.random.default_rng(172);n=18000
z=rng.uniform(-6810,-6620,n);d=(3.25+rng.uniform(0,.75,n))*rng.choice([-1,1],n);uv=coordinates(z,d)
edge=(np.abs(d)-3.25)/.75
def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
dust=smooth(0,1,edge)[:,None]
def finish(p,wet):
    gain=np.clip((p@rgb_w)/.1137,.57,1.56)[:,None]
    chroma=np.clip(p/np.array([.1505,.1080,.0622]),.62,1.52)
    detail=.72*gain+.28*chroma
    return (1+(detail-1)*(.84-.12*dust))*(1+(np.array([1.035,1.020,.977])-1)*dust*(1-wet))*(1-.17*wet)
result=[]
for size in (768,128,64,32,16):
    factor=768//size; m=src.reshape(size,factor,size,factor,3).mean((1,3))
    p=sample(m,uv);dry=finish(p,0);wet=finish(p,1);luma=dry@rgb_w;wet_luma=wet@rgb_w
    spread=np.quantile(luma,[.05,.5,.95])
    corr=[float(np.corrcoef(p@rgb_w,sample(m,coordinates(z+k,d))@rgb_w)[0,1]) for k in (3.2,6.4,9.6,12.8)]
    assert .92<luma.mean()<1.06 and wet_luma.mean()<luma.mean()*.85 and wet_luma.mean()>luma.mean()*.78
    assert .60<dry.min() and dry.max()<1.55
    if size>=64: assert spread[2]-spread[0]>.18 and max(abs(v) for v in corr)<.35
    result.append(dict(mipSize=size,dryMean=float(luma.mean()),dryQuantiles=spread.tolist(),wetMean=float(wet_luma.mean()),correlations=corr))
# Normal amplitude is softened at full near strength and remains positive-z.
nrm=sample(normal,uv);new_xy=nrm[:,:2]*.58;new_z=np.maximum(nrm[:,2],.28)
tilt=np.degrees(np.arctan2(np.linalg.norm(new_xy,axis=1),new_z))
assert np.quantile(tilt,.95)>8 and np.quantile(tilt,.99)<35 and np.all(new_z>0)
print(json.dumps(dict(ok=True,positions=n,assetLinearMean=mean.tolist(),mipResults=result,normalTiltP95=float(np.quantile(tilt,.95)),normalTiltP99=float(np.quantile(tilt,.99)),note='No live raster/FPS claim'),indent=2))
