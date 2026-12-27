import numpy as np,os,shutil,sys
from PIL import Image
# hills of the world in tiles of 1024 pixels, the world being 16384 wide; one shading for all, so that nothing meets at a line
O='ui/gra/gory';shutil.rmtree(O,ignore_errors=True);os.makedirs(O)
e=np.load('/tmp/dem6.npy',mmap_mode='r');RES=16384;TOP=7*256;gain=float(sys.argv[1]);Q=int(sys.argv[2])
names=[];tot=0
def shade(y0,y1):
    a=np.array(e[max(0,y0-2):y1+2],np.float32);p=y0-max(0,y0-2);a=np.maximum(a,0);sea=a<=0
    y=(np.arange(a.shape[0])+max(0,y0-2)+TOP+.5)/RES;lat=np.arctan(np.sinh(np.pi*(1-2*y)));m=(40075016/RES*np.cos(lat))[:,None]
    w=np.pad(a,((0,0),(1,1)),'wrap');gx=((w[:,2:]-w[:,:-2])/2)/m;gy=np.gradient(a,axis=0)/m
    s=(gx*.75+gy*.66)*gain;dark=1-np.exp(-np.clip(-s,0,2)*1.25);hi=np.clip((a-700)/3100,0,1)**.8;k=(1-dark*.5)[...,None]
    r=np.stack([255-hi*18,255-hi*44,255-hi*78],-1)*k+(1-k)*np.array([48,30,60],np.float32);r[sea]=255
    return np.clip(r,0,255).astype(np.uint8)[p:p+y1-y0]
for ty in range(1,12):
    y0=ty*1024-TOP;y1=y0+1024
    if y1<=0 or y0>=e.shape[0]: continue
    a,b=max(0,y0),min(e.shape[0],y1);r=np.full((1024,16384,3),255,np.uint8);r[a-y0:b-y0]=shade(a,b)
    for tx in range(16):
        t=r[:,tx*1024:tx*1024+1024]
        if (t.min(2)<246).sum()<300: continue
        f=f'{O}/{tx}_{ty}.webp';Image.fromarray(t).save(f,quality=Q,method=6);tot+=os.path.getsize(f);names.append(f'{tx}_{ty}')
print(len(names),'kafli',tot>>10,'KB, najwiekszy',max(os.path.getsize(f'{O}/{n}.webp') for n in names)>>10);open('/tmp/kafle.txt','w').write(' '.join(names))
