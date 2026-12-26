"""Create the compact unbadged 911 derivative from the pinned CC-BY source.
No downloads. Requires NumPy and Pillow, outputs an embedded local GLB.
"""
from pathlib import Path
import hashlib, io, json, struct, collections
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'docs/assets/cars/porsche-992-turbo-s-preview.glb'
OUT=SRC.with_name('porsche-992-compact.glb')
raw=SRC.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='95de46cf861c957840d5e20c0863bcd7ff079462f20bd388da8e2bfbe48d75dc'
size,kind=struct.unpack_from('<II',raw,12); assert kind==0x4e4f534a
src=json.loads(raw[20:20+size]); m,kind=struct.unpack_from('<II',raw,20+size); assert kind==0x004e4942
bin_data=raw[28+size:28+size+m]
parent={child:i for i,node in enumerate(src['nodes']) for child in node.get('children',[])}

def accessor(i):
 a=src['accessors'][i]; v=src['bufferViews'][a['bufferView']]
 dtype={5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]; k={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
 byte=np.dtype(dtype).itemsize;off=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',k*byte)
 return np.ndarray((a['count'],k),dtype=dtype,buffer=bin_data,offset=off,strides=(stride,byte)).copy()

def mesh_category(name,mat,ancestor):
 if ancestor.startswith('wheel_'):
  if mat.endswith('_tire'): return 'tyre'
  if mat.endswith('_rim') or mat.endswith('_chrome'):return 'wheelMetal'
  if mat.endswith('_disc'):return 'wheelDark'
  return None
 if mat.startswith('mat_cab_') or mat.startswith('mat_under_'):return None
 if mat in ('mat_body_inner_paint','mat_body_striker','mat_body_interior','mat_body_leather','mat_body_leather_trim','mat_body_speaker','mat_body_chrome_in'):return None
 if mat=='mat_body_paint':return 'paint'
 if mat=='mat_body_plate':return 'plate'
 if 'glass_lamp' in mat or 'tail_glass' in mat:return 'lampCover'
 if mat in ('mat_body_glass_front','mat_body_glass_rear','mat_body_glass_side','mat_body_glass'):return 'glass'
 if 'lamp_brake' in mat or 'lamp_tail' in mat:return 'tail'
 if 'lamp_low' in mat or 'lamp_ring' in mat or 'lamp_reverse' in mat:return 'headlight'
 if 'amber' in mat or 'reflector' in mat:return 'amber'
 if 'exhaust' in mat or 'black_metal' in mat or 'mirror_glass' in mat or 'lamp_grid' in mat:return 'metal'
 return 'trim'

# Positions, normals, and UV charts form the clustering key; preserve hard
# normal/UV boundaries and collapse only within an individual source primitive.
def compact(pos,normal,uv,faces,cell):
 # Preserve uninterrupted exterior skins; cross-surface clustering can expose
 # jagged inner trim through the visible body.
 if cell<=0:return pos,normal,uv,faces.astype(np.uint32)
 pkey=np.rint(pos/cell).astype(np.int32)
 feat=np.column_stack((pkey,np.rint(normal/.95),np.rint(uv/.12))).astype(np.int32)
 _,inv=np.unique(feat,axis=0,return_inverse=True)
 n=int(inv.max())+1; cnt=np.bincount(inv,minlength=n)
 def avg(array):return np.column_stack([np.bincount(inv,weights=array[:,j],minlength=n)/cnt for j in range(array.shape[1])]).astype(np.float32)
 p,norm,u=avg(pos),avg(normal),avg(uv)
 # UV/normal chart vertices in one spatial cluster must share the same
 # position, otherwise chart boundaries crack during reduction.
 _,pinv=np.unique(pkey,axis=0,return_inverse=True)
 pcnt=np.bincount(pinv); pc=np.column_stack([np.bincount(pinv,weights=pos[:,j])/pcnt for j in range(3)])
 _,first=np.unique(inv,return_index=True);p=pc[pinv[first]].astype(np.float32)
 norm/=np.maximum(1e-8,np.linalg.norm(norm,axis=1,keepdims=True))
 f=inv[faces]; ok=(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2]); f=f[ok]
 # Remove duplicated triangles with matching winding-independent vertices and unused vertices.
 _,keep=np.unique(np.sort(f,axis=1),axis=0,return_index=True);f=f[np.sort(keep)]
 used,reindex=np.unique(f,return_inverse=True); f=reindex.reshape((-1,3)).astype(np.uint32)
 return p[used],norm[used],u[used],f

# Preserve the source's physical wheel anchors. Ignore only its root display
# rotation; the original car faces -Z in game space.
parts=collections.defaultdict(list)
for i,node in enumerate(src['nodes']):
 if 'mesh' not in node:continue
 a=parent[i];offset=np.zeros(3,dtype=np.float32);group='body'
 while src['nodes'][a].get('name')!='porsche_911_turbo_s_root':
  par=src['nodes'][a];nm=par['name']
  if nm.startswith('wheel_'):
   group=nm; break
  assert 'rotation' not in par and 'scale' not in par and 'matrix' not in par
  offset+=par.get('translation',[0,0,0]);a=parent[a]
 for pr in src['meshes'][node['mesh']]['primitives']:
  mat=src['materials'][pr['material']]['name']; role=mesh_category(node['name'],mat,group)
  if role is None:continue
  p=accessor(pr['attributes']['POSITION'])+offset;n=accessor(pr['attributes']['NORMAL']);uv=accessor(pr['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in pr['attributes'] else np.zeros((len(p),2),dtype=np.float32);f=accessor(pr['indices']).reshape((-1,3))
  cell={'plate':.012,'paint':0,'glass':0,'trim':.085,'metal':.060,'tail':.027,'headlight':.038,'lampCover':.048,'amber':.033,'tyre':.045,'wheelMetal':.060,'wheelDark':.085}[role]
  parts[group,role].append(compact(p,n,uv,f,cell))

out={'asset':{'version':'2.0','generator':'Coastline compact derivative generator'},'scene':0,'scenes':[{'nodes':[0]}], 'nodes':[{'name':'PorscheCompact','children':[]}], 'meshes':[], 'materials':[], 'accessors':[], 'bufferViews':[], 'buffers':[], 'images':[], 'textures':[], 'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}]}
blob=bytearray()
def view(data,target=None):
 while len(blob)%4:blob.append(0)
 bv={'buffer':0,'byteOffset':len(blob),'byteLength':len(data)}
 if target:bv['target']=target
 blob.extend(data);out['bufferViews'].append(bv);return len(out['bufferViews'])-1

def attr(data,kind):
 typ=5126 if kind!='SCALAR' else (5123 if int(np.max(data))<=65535 else 5125)
 data=np.asarray(data,dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[typ])
 a={'bufferView':view(data.tobytes(),34962 if typ==5126 else 34963),'byteOffset':0,'componentType':typ,'count':len(data),'type':kind}
 if kind=='VEC3':a['min']=data.min(axis=0).tolist();a['max']=data.max(axis=0).tolist()
 if kind=='SCALAR':a['min']=[int(data.min())];a['max']=[int(data.max())]
 out['accessors'].append(a);return len(out['accessors'])-1

for source_index,pixels in [(0,768),(3,512)]:
 im=src['images'][source_index];v=src['bufferViews'][im['bufferView']]; ib=bin_data[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
 image=Image.open(io.BytesIO(ib)).convert('RGB').resize((pixels,pixels),Image.Resampling.LANCZOS)
 # JPEG is broadly supported by mobile Safari and much lighter than the source PNG.
 fp=io.BytesIO();image.save(fp,format='JPEG',quality=86,optimize=True)
 out['images'].append({'name':im['name']+' compact','bufferView':view(fp.getvalue()),'mimeType':'image/jpeg'})
 out['textures'].append({'source':len(out['images'])-1,'sampler':0})

# Fewer opaque PBR groups and a single translucent lamp cover. Opaque dark
# glazing hides omitted interior when the compact exterior is in chase view.
mat_config={
 'plate':([.018,.018,.018,1],.62,0,None,None),
 'paint':([.361307,.371238,.381326,1],.30,.65,0,None),
 'glass':([.034,.052,.065,1],.18,.20,None,None),
 'trim':([.90,.90,.90,1],.52,.05,0,None),
 'metal':([.90,.90,.90,1],.26,.80,0,None),
 'tail':([.85,.10,.08,1],.16,.0,0,[.75,.008,.004]),
 'headlight':([.9,.9,.9,1],.20,.25,0,[.24,.24,.22]),
 'lampCover':([.19,.21,.24,.22],.13,.05,None,None),
 'amber':([1,.57,.20,1],.22,.10,0,[.12,.04,.0]),
 'tyre':([.60,.60,.60,1],.85,0,1,None),
 'wheelMetal':([.84,.84,.84,1],.31,.74,1,None),
 'wheelDark':([.43,.43,.43,1],.44,.80,1,None),
}
materials={}
for role,(factor,rough,metal,texture,emissive) in mat_config.items():
 pbr={'baseColorFactor':factor,'roughnessFactor':rough,'metallicFactor':metal}
 if texture is not None:pbr['baseColorTexture']={'index':texture}
 m={'name':role,'pbrMetallicRoughness':pbr}
 if emissive is not None:m['emissiveFactor']=emissive
 if role=='lampCover':m['alphaMode']='BLEND';m['doubleSided']=True
 materials[role]=len(out['materials']);out['materials'].append(m)

wheel_names=['wheel_fl','wheel_fr','wheel_rl','wheel_rr']; groups={'body':0}
for nm in wheel_names:
 node=next(n for n in src['nodes'] if n.get('name')==nm and 'children' in n)
 groups[nm]=len(out['nodes']);out['nodes'][0]['children'].append(groups[nm]);out['nodes'].append({'name':nm,'translation':node['translation'],'rotation':node.get('rotation',[0,0,0,1]),'children':[]})
triangles=0
for (group,role),chunks in parts.items():
 # Mesh transforms are baked into group space to merge source materials.
 pos=np.concatenate([x[0] for x in chunks]);norm=np.concatenate([x[1] for x in chunks]);uv=np.concatenate([x[2] for x in chunks]);offset=0; faces=[]
 for p,n,u,f in chunks:faces.append(f+offset);offset+=len(p)
 face=np.concatenate(faces).reshape(-1); triangles+=len(face)//3
 mesh={'name':group+'_'+role,'primitives':[{'attributes':{'POSITION':attr(pos,'VEC3'),'NORMAL':attr(norm,'VEC3'),'TEXCOORD_0':attr(uv,'VEC2')},'indices':attr(face,'SCALAR'),'material':materials[role],'mode':4}]}
 mesh_idx=len(out['meshes']);out['meshes'].append(mesh);out['nodes'][groups[group]]['children'].append(len(out['nodes']));out['nodes'].append({'name':mesh['name'],'mesh':mesh_idx})
 print(group,role,len(face)//3)
out['buffers'].append({'byteLength':len(blob)})
json_bytes=json.dumps(out,separators=(',',':')).encode();json_bytes+=b' '*((-len(json_bytes))%4);blob+=b'\0'*((-len(blob))%4)
result=struct.pack('<III',0x46546c67,2,12+8+len(json_bytes)+8+len(blob))+struct.pack('<II',len(json_bytes),0x4e4f534a)+json_bytes+struct.pack('<II',len(blob),0x004e4942)+blob
OUT.write_bytes(result)
print('TOTAL',triangles,'meshes',len(out['meshes']),'bytes',len(result),'sha',hashlib.sha256(result).hexdigest())
