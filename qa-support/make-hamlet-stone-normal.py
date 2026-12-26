"""Derived, NOT measured normal approximation for the existing CC0 stone photo.
No external assets. Periodic filtering and finite differences preserve repeat UVs.
"""
from pathlib import Path
import hashlib, numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[1]/'docs/assets/environment'
source=root/'stone_wall_512.webp'
assert hashlib.sha256(source.read_bytes()).hexdigest()=='dba9095a14fe0a92c01c3ccb94c46ed405e8ab3be0628941005a5d0e4177b71c'
s=np.asarray(Image.open(source).convert('RGB'),dtype=np.float64)/255
linear=np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4)
y=linear@np.array([.2126,.7152,.0722]);n=512
f=np.fft.fft2(y);fy,fx=np.meshgrid(np.fft.fftfreq(n),np.fft.fftfreq(n),indexing='ij');q=fx*fx+fy*fy
def gaussian(sigma):return np.fft.ifft2(f*np.exp(-2*np.pi*np.pi*sigma*sigma*q)).real
# Suppress baked fine noise and broad stone colour/lighting; retain local mortar edges.
h=gaussian(1.35)-gaussian(13.0);scale=max(float(np.percentile(np.abs(h),95)),1e-9)
h=np.clip(h/scale,-1,1)*.006 # ±6 mm proxy height at the documented 2m tile scale
step=2/n;dx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*step);dy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*step)
mag=np.hypot(dx,dy);shrink=np.minimum(1,.31/np.maximum(mag,1e-9));dx*=shrink;dy*=shrink
# Image rows point down, GL UV V points up; normal Y is +image-height derivative.
normal=np.stack([-dx,dy,np.ones_like(dx)],axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
enc=np.rint((normal*.5+.5)*255).astype(np.uint8);out=root/'hamlet-stone-normal-512.png';Image.fromarray(enc,'RGB').save(out,optimize=True)
print('source SHA',hashlib.sha256(source.read_bytes()).hexdigest(),'normal SHA',hashlib.sha256(out.read_bytes()).hexdigest(),'bytes',out.stat().st_size,'max slope',mag.max(),'clamped',np.max(np.hypot(dx,dy)))
