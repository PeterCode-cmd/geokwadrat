import concurrent.futures as cf,urllib.request,io,sys,numpy as np
from PIL import Image
import os
os.makedirs('/tmp/dem',exist_ok=True)
def tile(z,x,y):
    f=f'/tmp/dem/{z}_{x}_{y}.png'
    if not os.path.exists(f):
        for k in range(4):
            try: d=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',timeout=60).read();open(f,'wb').write(d);break
            except Exception as e: err=e
        else: print('brak',z,x,y,err);return None
    a=np.asarray(Image.open(f).convert('RGB')).astype(np.float32);return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def grid(z,x0,x1,y0,y1,k):
    n=256//k;o=np.zeros(((y1-y0)*n,(x1-x0)*n),np.float32)
    with cf.ThreadPoolExecutor(16) as p:
        J={p.submit(tile,z,x,y):(x,y) for x in range(x0,x1) for y in range(y0,y1)}
        for j in cf.as_completed(J):
            x,y=J[j];a=j.result()
            if a is not None: o[(y-y0)*n:(y-y0+1)*n,(x-x0)*n:(x-x0+1)*n]=a.reshape(n,k,n,k).mean((1,3))
    return o
if __name__=='__main__':
    np.save('/tmp/dem_swiat.npy',grid(5,0,32,0,32,2)); np.save('/tmp/dem_pl.npy',grid(8,135,148,75,91,2)); print('ok')
