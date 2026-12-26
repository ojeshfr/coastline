"""Check derived normal amplitude and cyclic texture seam on the exact local asset."""
from pathlib import Path
from PIL import Image
import numpy as np, hashlib,json
p=Path(__file__).resolve().parents[1]/'docs/assets/environment/hamlet-stone-normal-512.png'
assert hashlib.sha256(p.read_bytes()).hexdigest()=='ed63da00f663178a13a4caabfc05efdf6da98ec6aca9cb9315e2761b37a685b9'
a=np.asarray(Image.open(p),dtype=float)/255*2-1; assert a.shape==(512,512,3)
norm=np.linalg.norm(a,axis=2);xy=np.hypot(a[:,:,0],a[:,:,1]);assert norm.min()>.99 and norm.max()<1.01;assert xy.max()<.31 and a[:,:,2].min()>.95
metrics=[]
for axis in [0,1]:
 d=np.linalg.norm(a-np.roll(a,1,axis=axis),axis=2);seam=np.take(d,0,axis=axis);interior=np.take(d,np.arange(1,512),axis=axis)
 assert seam.max()<interior.max() and seam.mean()<1.4*interior.mean()
 metrics.append({'axis':axis,'seamMean':float(seam.mean()),'seamMax':float(seam.max()),'interiorMean':float(interior.mean()),'interiorMax':float(interior.max())})
print(json.dumps({'maxXY':float(xy.max()),'minZ':float(a[:,:,2].min()),'normalLengthMin':float(norm.min()),'normalLengthMax':float(norm.max()),'seams':metrics}))
