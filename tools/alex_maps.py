"""Makes the skin of Alex (run alex_scalp.py after it, which takes the black paint off the scalp): maps/alex.jpg, maps/alex_colour.jpg, the finer front of the face in maps/alex_face.jpg and maps/4k/alex_face.jpg, and every map on its own.

    pip install numpy scipy opencv-python-headless numba trimesh embreex
    python tools/alex_maps.py <folder with the generated pictures> <folder for the single maps>     # NeuralCharacterEngine lies beside this folder

The generated pictures were painted by Nano Banana 3 (Google) from Alex's earlier skin picture, in the same uv layout: head_albedo and body_albedo (colour), nb_height and
nb_bodyheight (fine height), nb_rough and nb_spec (roughness and shine of the head). in_head is the earlier picture, for the painted brows. They are too large for this repo.
nb_face0 to nb_face3 are the front of the face, four times as fine, see alex_face.py.

What comes from where:
- generated: albedo; height (only what is finer than about 3 mm is kept, the shape itself is in the mesh); where the head is rough and how much it shines
- derived from those: normal, cavity, the pores in roughness, shine and roughness of the limbs, blood and melanin (the colour, turned back by the fit in src/skin_colour.wgsl.js)
- computed from the mesh with rays: occlusion (10 cm), thickness (5 cm is white), curvature (128 is flat, 4 per metre for each step); scatter is made from thickness, lips and blood
Head and body are two tiles of 4096: the head is the right half of the uv, the body the left half. None of it was measured on a person.
"""
import json, os, struct, sys
from pathlib import Path
import cv2, numba as nb, numpy as np, trimesh
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector as R
import alex_face as face

HERE = Path(__file__).resolve().parent.parent
ALEX = HERE.parent / "NeuralCharacterEngine/examples/alex.glb"
IN, OUT = (Path(p) for p in sys.argv[1:3])

def load(path):
    b=open(path,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);B=b[28+n:]
    T={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32};C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t=np.dtype(T[a['componentType']]);c=C[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0);s=v.get('byteStride',t.itemsize*c)
        raw=np.lib.stride_tricks.as_strided(np.frombuffer(B,np.uint8)[o:],(a['count'],t.itemsize*c),(s,1)).copy()
        x=raw.reshape(-1).view(t).reshape(a['count'],c)
        if a.get('normalized'): x=x/np.iinfo(t).max
        return x
    out=[]
    for m in j['meshes']:
        for p in m['primitives']:
            out.append(dict(mat=j['materials'][p['material']]['name'],idx=acc(p['indices']).reshape(-1,3).astype(int),**{k:acc(v) for k,v in p['attributes'].items()}))
    return j,out
@nb.njit
def rast(uv,idx,at,S,out,cov):
    for t in range(len(idx)):
        a,b,c=idx[t];p=uv[a]*S-.5;q=uv[b]*S-.5;r=uv[c]*S-.5
        d=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
        if abs(d)<1e-9: continue
        x0=max(0,int(np.floor(min(p[0],q[0],r[0]))));x1=min(S-1,int(np.ceil(max(p[0],q[0],r[0]))))
        y0=max(0,int(np.floor(min(p[1],q[1],r[1]))));y1=min(S-1,int(np.ceil(max(p[1],q[1],r[1]))))
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                u=((x-p[0])*(r[1]-p[1])-(y-p[1])*(r[0]-p[0]))/d;v=((q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0]))/d
                if u<-.01 or v<-.01 or u+v>1.01: continue
                out[y,x]=at[a]*(1-u-v)+at[b]*u+at[c]*v;cov[y,x]=t+1
def bake():
    j,ps=load(ALEX);S=2048
    sk=[p for p in ps if p['mat']=='skin'][0]
    # curvature per welded vertex: mean curvature 1/m via divergence of normals along edges
    P=sk['POSITION'].astype(float);N=sk['NORMAL'].astype(float);F=sk['idx']
    key=np.unique(np.round(P,5),axis=0,return_inverse=True)[1].ravel()
    E=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]);E=np.vstack([E,E[:,::-1]])
    d=P[E[:,1]]-P[E[:,0]];k=((N[E[:,1]]-N[E[:,0]])*d).sum(1)/np.maximum((d*d).sum(1),1e-10)
    n=key.max()+1;c=np.bincount(key[E[:,0]],k,n)/np.maximum(np.bincount(key[E[:,0]],minlength=n),1)
    for _ in range(2): c=.5*c+.5*np.bincount(key[E[:,0]],c[key[E[:,1]]],n)/np.maximum(np.bincount(key[E[:,0]],minlength=n),1)
    A=np.hstack([P,N,c[key][:,None],sk['_MARKS'][:,:3]]).astype(np.float64)
    out=np.zeros((S,S,A.shape[1]));cov=np.zeros((S,S),np.int64)
    rast(sk['TEXCOORD_0'].astype(float),F,A,S,out,cov)
    # triangle normals at hits; whole body (suit+skin+eyes) for occlusion
    V=[];FF=[];o=0
    for p in ps:
        if p['mat']=='lashes':continue
        V.append(p['POSITION']);FF.append(p['idx']+o);o+=len(p['POSITION'])
    m=trimesh.Trimesh(np.vstack(V),np.vstack(FF),process=False);r=R(m)
    ys,xs=np.nonzero(cov);p=out[ys,xs,:3];nn=out[ys,xs,3:6];nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9
    rng=np.random.default_rng(0);K=48
    t=np.where(np.abs(nn[:,:1])>.7,[[0,1,0]],[[1,0,0]]);t=np.cross(nn,t);t/=np.linalg.norm(t,axis=1,keepdims=True);b=np.cross(nn,t)
    ao=np.zeros(len(p));th=np.zeros(len(p))
    for k in range(K):
        ph=2*np.pi*((k*0.61803)%1)+rng.random(len(p))*6.283;s=np.sqrt((k+.5)/K);h=np.sqrt(1-s*s)
        dd=t*(np.cos(ph)*s)[:,None]+b*(np.sin(ph)*s)[:,None]+nn*h
        # occlusion, within 10 cm, fading with distance
        loc,ri,_=r.intersects_location(p+nn*4e-4,dd,multiple_hits=False)
        dist=np.full(len(p),9.);dist[ri]=np.linalg.norm(loc-(p+nn*4e-4)[ri],axis=1);ao+=np.clip(dist/.1,0,1)
        if k<32:
            ss=s*.5;hh=np.sqrt(1-ss*ss);di=-(nn*hh+t*(np.cos(ph)*ss)[:,None]+b*(np.sin(ph)*ss)[:,None])
            loc,ri,_=r.intersects_location(p-nn*4e-4,di,multiple_hits=False)
            dist=np.full(len(p),.1);dist[ri]=np.minimum(.1,np.linalg.norm(loc-(p-nn*4e-4)[ri],axis=1));th+=1/np.maximum(dist,5e-4)
    res=np.zeros((S,S,2));res[ys,xs,0]=ao/K;res[ys,xs,1]=32/th
    return dict(a=out.astype(np.float32),cov=cov,ao=res[...,0].astype(np.float32),th=res[...,1].astype(np.float32))
S=4096;STEP=2.16e-6
read=lambda f:cv2.imread(str(IN/f))
G=lambda i,s:cv2.GaussianBlur(i,(0,0),s)
z=bake()
FIT=np.array([[-0.54584,-0.99621,-1.3061],[-1.3594,-2.0269,-2.8995],[0.4064,0.78233,1.221],[-0.11647,-0.22085,-0.17655],[-0.17649,-0.56412,-0.58067],[-0.077771,-0.21729,-0.18833],[-0.01786,-0.025037,-0.01648],[0.069086,0.26387,0.51102],[0.020411,0.098354,0.13969],[-0.62127,-0.65691,-0.95116]])
def lut():
    M,B=np.meshgrid(np.linspace(0,1,81),np.linspace(-1,1,81),indexing='ij');m=2**(5*(M-1));b=B
    f=np.stack([np.ones_like(m),m,m*m,m**3,b,b*b,b**3,m*b,m*b*b,np.sqrt(m)],-1)@FIT   # log of linear colour
    q=(np.arange(48)+.5)/48;R=np.stack(np.meshgrid(q,q,q,indexing='ij'),-1).reshape(-1,3)
    i=cKDTree(f.reshape(-1,3)).query(np.log(np.maximum(R**2.2,1e-3)))[1]
    return M.ravel()[i].reshape(48,48,48).astype(np.float32),B.ravel()[i].reshape(48,48,48).astype(np.float32)
LM,LB=lut()
# The fit knows no skin as light as this picture under its white: so the median of the face is laid on resting skin of melanin 0.25, and the maps tell how far each point lies from that.
REST=np.exp(np.array([1,(q:=2**(5*(.25-1))),q*q,q**3,0,0,0,0,0,np.sqrt(q)])@FIT)
MED=np.median(read('head_albedo.png')[1700:2900:4,900:3600:4].reshape(-1,3),0)[::-1]
def pigments(bgr):
    q=(((bgr[...,::-1].astype(np.float32)/255)**2.2)*(REST/(MED/255)**2.2)).clip(0,1)**(1/2.2)*48-.5;p=[q[...,k] for k in(0,1,2)]
    return [cv2.GaussianBlur(nd.map_coordinates(L,p,order=1,mode='nearest').astype(np.float32),(0,0),1.2) for L in(LM,LB)]
def tile(img,head):   # generated picture to tile
    if head:
        t=np.zeros((S,S)+img.shape[2:],img.dtype);r=cv2.resize(img,(S,3276),interpolation=cv2.INTER_AREA if img.shape[1]>S else cv2.INTER_CUBIC);t[:3276]=r;t[3276:]=r[-1:];return t
    return cv2.resize(img,(S,S),interpolation=cv2.INTER_CUBIC) if img.shape[0]!=S else img
def make(head,out):
    os.makedirs(out,exist_ok=True);x=slice(1024,2048) if head else slice(0,1024);n='head' if head else 'body'
    cov=z['cov'][:,x]>0;cov=nd.binary_closing(np.pad(cov,8),iterations=3)[8:-8,8:-8]
    up=lambda m,i=cv2.INTER_CUBIC:cv2.resize(m.astype(np.float32),(S,S),interpolation=i)
    C=up(cov,cv2.INTER_LINEAR)>.5
    # beyond the edge of a piece: its nearest colour, so that smaller copies stay clean
    small=nd.distance_transform_edt(~cv2.erode(C[::2,::2].astype(np.uint8),np.ones((3,3))).astype(bool),return_distances=False,return_indices=True)
    def bleed(m):
        s=m[::2,::2][small[0],small[1]];s=cv2.resize(s,(S,S),interpolation=cv2.INTER_NEAREST);r=m.copy();o=~cv2.erode(C.astype(np.uint8),np.ones((3,3))).astype(bool);r[o]=s[o];return r
    save=lambda name,m:cv2.imwrite(f'{out}/{name}.png',bleed(m.clip(0,255).round().astype(np.uint8)),[cv2.IMWRITE_PNG_COMPRESSION,5])
    def baked(m,s=1.):   # smooth, but only within the piece
        w=cov.astype(np.float32);m=m[:,x].astype(np.float32);i=nd.distance_transform_edt(z['cov'][:,x]==0,return_distances=False,return_indices=True);m=m[i[0],i[1]]
        return up(cv2.GaussianBlur(m,(0,0),s))
    alb=tile(read(n+'_albedo.png'),head)
    if head:
        near,high,use=face.joined(IN,alb);alb=alb.copy();alb[face.Y:face.Y+face.H,face.X:face.X+face.W]=face.small(near).clip(0,255).round()
    save('albedo',alb)
    g=lambda f:cv2.cvtColor(tile(read(f),head),cv2.COLOR_BGR2GRAY).astype(np.float32)
    raw=g('nb_height.png' if head else 'nb_bodyheight.png')
    h=raw-G(raw,18);h-=np.median(h[C]);h=np.where(np.abs(h)>45,np.sign(h)*(45+(np.abs(h)-45)*.4),h)
    gray=cv2.cvtColor(alb,cv2.COLOR_BGR2GRAY).astype(np.float32)
    P=baked;lips=P(z['a'][...,7],1).clip(0,1);nails=P(z['a'][...,8],1).clip(0,1);wet=P(z['a'][...,9],1).clip(0,1)
    hair=np.zeros((S,S),np.float32)
    if head:
        yy=np.linspace(0,1,S)[:,None]
        hair=np.clip((95-G(gray,14))/45,0,1);hair[lips>.1]=0
        for cx,cy in((.476,.61),(.524,.61),(.592,.452),(.408,.452)): cv2.circle(hair,(int(cx*S),int(cy*3276)),int(.055*S),0,-1)
        hair=G(hair,6)
    h*=.8*(1-hair)
    if head:
        u=face.small(use);part=h[face.Y:face.Y+face.H,face.X:face.X+face.W];part[:]=part*(1-u)+face.small(high)*u
        top=face.finer(near,high,use,alb,h);cv2.imwrite(out+'/../face_finer.png',top)
        for k in range(4):   # each tile on its own, for other programs
            v,q=divmod(k,2);at=np.s_[v*3328:(v+1)*3328,q*4096:(q+1)*4096];os.makedirs(out+'/../face',exist_ok=True)
            cv2.imwrite(out+f'/../face/albedo_{k+1}.png',near[at].round().astype(np.uint8));cv2.imwrite(out+f'/../face/height_{k+1}.png',(128+(high*use+face.crop(h)*(1-use))[at]).clip(0,255).round().astype(np.uint8))
        del near,high,use
    save('height',128+h)
    metres=h*STEP
    pos=[P(z['a'][...,k],1.2) for k in range(3)]
    d=lambda ax:np.sqrt(sum(np.gradient(q,axis=ax)**2 for q in pos));dx,dy=d(1),d(0)
    med=np.median(dx[C]);print(n,'mm per dot',np.median(dx[C])*1e3,np.median(dy[C])*1e3)
    dx=np.clip(G(dx,8),med*.35,med*4);dy=np.clip(G(dy,8),med*.35,med*4)
    nx=-cv2.Sobel(metres,cv2.CV_32F,1,0,scale=1/8)/dx;ny=cv2.Sobel(metres,cv2.CV_32F,0,1,scale=1/8)/dy
    l=np.sqrt(nx*nx+ny*ny+1);print('steepest 1% of slopes',np.percentile(np.hypot(nx,ny)[C],99))
    save('normal',np.stack([1/l,ny/l,nx/l],-1)*127.5+127.5)
    save('cavity',255*np.clip(1+np.minimum(h,0)/60,0,1))
    dark=np.clip(-h,0,60);
    if head:
        r=g('nb_rough.png');lo=G(r,30);R=(lo-150)*.9+150+dark*.8-np.clip(h,0,30)*.25;R=R*(1-hair)+185*hair
        s=g('nb_spec.png');Sp=(G(s,24)-140)*.75+128+ (s-G(s,24))*.55;Sp=Sp*(1-hair)+64*hair
    else:
        rng=np.random.default_rng(4);patch=sum(cv2.resize(rng.standard_normal((k,k)).astype(np.float32),(S,S),interpolation=cv2.INTER_CUBIC)*a for k,a in((14,5),(50,4),(170,2)))
        R=152+patch+dark*.8-np.clip(h,0,30)*.25;Sp=122-patch*.8-dark*.9+np.clip(h,0,30)*.3;R=R*(1-nails)+85*nails;Sp=Sp*(1-nails)+165*nails
    save('roughness',R);save('specular',Sp)
    m,b=pigments(alb);m=m*(1-hair)+.35*hair;b=b*(1-hair)
    save('melanin',m*255);save('blood',b*127.5+127.5)
    ao=P(z['ao'],1.6);th=P(np.minimum(z['th'],.05),1.2)
    save('occlusion',ao*255);save('thickness',th/.05*255);cu=P(z['a'][...,6],1.2);save('curvature',128+cu*.25)
    thin=np.exp(-th/.008);save('scatter',255*np.clip((.50+.45*thin+.18*lips+.10*np.clip(b,0,1))*(1-hair*.8)*(1-.5*nails),0,1))
    if head:   # painted brows for programs without strands
        o=tile(read('in_head.png'),True).astype(np.float32);og=cv2.cvtColor(o.astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)
        k=np.zeros((S,S),np.float32)
        for q in((.345,.40,.44,.355,.475,.435),):
            pts=np.array([[.335,.40],[.36,.362],[.43,.362],[.49,.425],[.478,.437],[.42,.40],[.36,.405]])
            for f in(0,1):
                u=pts.copy();u[:,0]=1-u[:,0] if f else u[:,0];cv2.fillPoly(k,[(u*[S,3276]).astype(np.int32)],1)
        k=G(k,16);a=np.clip((G(og,40)-og+4)/38,0,1)*k;save('brow_mask',a*255)
        save('albedo_brows',alb*(1-a[...,None])+np.minimum(o,alb)*a[...,None])
if __name__=='__main__':
    for w in('head','body'): make(w=='head',str(OUT/w))
    both=lambda f:np.hstack([cv2.imread(str(OUT/w/(f+'.png')),cv2.IMREAD_COLOR) for w in('body','head')])
    colour=both('albedo');three=np.stack([both(f)[...,0] for f in('specular','roughness','height')],-1)   # blue, green, red
    (HERE/'maps/4k').mkdir(exist_ok=True);write=lambda f,m,q,full:cv2.imwrite(str(HERE/'maps'/f),m,[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444 if full else cv2.IMWRITE_JPEG_SAMPLING_FACTOR_420])
    for name,m,q in(('alex_colour',colour,90),('alex',three,88)): write(name+'.jpg',cv2.resize(m,(4096,2048),interpolation=cv2.INTER_AREA),q,name=='alex')
    top=cv2.imread(str(OUT/'face_finer.png'));write('4k/alex_face.jpg',top,82,True);write('alex_face.jpg',cv2.resize(top,(4096,3328),interpolation=cv2.INTER_AREA),82,True)
    print('the face lies at',face.AT)
