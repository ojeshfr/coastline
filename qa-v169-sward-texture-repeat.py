"""Measure actual existing sward asset repeat, at multiple downsampled scales.
Requires numpy and Pillow; no downloads or writes. Not a rendered game/FPS test.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image

rng = np.random.default_rng(169)
n = 16000
p = np.vstack([np.stack([rng.uniform(-100, 240, n), rng.uniform(z-192, z+192, n)], -1)
               for z in (-6720,-2400,0)])
rot = np.array([[.906307787,-.422618262],[.422618262,.906307787]])
def uv(points, warped):
    if not warped:
        return points*.5
    q=points@rot.T
    x,z=q.T
    return q*.5 + np.stack([.42*np.sin(.43*z+1.2)+.25*np.sin(.29*x+.18*z-.5),
                            .39*np.sin(.46*x-.8)+.22*np.sin(-.20*x+.31*z+1.7)],-1)
def sample(img,coords):
    h,w,_=img.shape
    xy=(coords%1)*np.array([w,h])-.5
    ij=np.floor(xy).astype(int); f=xy-ij
    x,y=ij.T; a,b=f.T; a,b=a[:,None],b[:,None]
    return (img[y%h,x%w]*(1-a)*(1-b)+img[y%h,(x+1)%w]*a*(1-b)
            +img[(y+1)%h,x%w]*(1-a)*b+img[(y+1)%h,(x+1)%w]*a*b)
def signals(a):
    return np.stack([a[:,:3]@np.array([.2126,.7152,.0722]),a[:,1]-a[:,0],a[:,3]],-1)
def corr(a,b):
    A=a-a.mean(0); B=b-b.mean(0)
    return np.mean(A*B,0)/(A.std(0)*B.std(0))
asset = Path(__file__).parent/'docs/assets/environment/sward-leaf-soil.webp'
lags = np.array([[2,0],[0,2],[2,2],[4,0],[0,4],[4,4],[6,0],[0,6],[8,0],[0,8]])
result=[]
for size in (16,32,64,128):
    image=np.asarray(Image.open(asset).convert('RGBA').resize((size,size),Image.Resampling.LANCZOS),float)/255
    before=signals(sample(image,uv(p,False))); after=signals(sample(image,uv(p,True)))
    old=np.array([corr(before,signals(sample(image,uv(p+d,False)))) for d in lags])
    candidate=np.array([corr(after,signals(sample(image,uv(p+d,True)))) for d in np.vstack([lags,lags@rot])])
    peak=np.max(np.abs(candidate),axis=0)
    # luma / green-minus-red / leaf alpha all retain their range and mean.
    assert np.min(old)>.999,old
    assert np.max(peak)<.45,peak
    assert np.max(np.abs(before.mean(0)-after.mean(0)))<.004
    ratio=after.std(0)/before.std(0)
    assert np.min(ratio)>.94 and np.max(ratio)<1.06,ratio
    result.append(dict(size=size,originalMinCorrelation=float(np.min(old)),candidatePeakCorrelation=peak.tolist(),candidateAverageCorrelation=np.mean(np.abs(candidate),axis=0).tolist(),standardDeviationRatio=ratio.tolist()))
print(json.dumps(dict(pass_=True,points=len(p),sites=['Stonegate','harbour','start'],channels=['luma','green-red','leaf alpha'],results=result),indent=2))
