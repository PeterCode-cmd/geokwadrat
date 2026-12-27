import numpy as np
from PIL import Image,ImageFilter
import os
def shade(e,top,res,gain,wide=None,q=55,out='x.webp',tint=(700,3800)):
    # top: mercator y (0..1) of the first row, res: world width in pixels at this scale
    H,W=e.shape;e=np.maximum(e,0);y=(np.arange(H)+.5)/res+top;lat=np.arctan(np.sinh(np.pi*(1-2*y)));m=40075016/res*np.cos(lat)
    gx=np.gradient(e,axis=1)/m[:,None];gy=np.gradient(e,axis=0)/m[:,None]
    s=(gx*.75+gy*.66)*gain          # light from the north-west: slopes that fall to the south-east... rise to it are lit
    dark=np.clip(-s,0,1.6);dark=1-np.exp(-dark*1.25)       # 0..0.86
    hi=np.clip((e-tint[0])/(tint[1]-tint[0]),0,1)**.8
    base=np.stack([255-hi*18,255-hi*44,255-hi*78],-1);k=(1-dark*.52)[...,None]
    rgb=base*k*np.array([1,1,1])+(1-k)*np.array([48,30,60])
    rgb[e<=0]=255
    im=Image.fromarray(np.clip(rgb,0,255).astype(np.uint8))
    if wide: im=im.resize((wide,round(H*wide/W)),Image.LANCZOS)
    im.save(out,quality=q,method=6);print(out,im.size,os.path.getsize(out)>>10,'KB')
w=np.load('/tmp/dem_swiat.npy')
my=lambda lat:.5-np.log((1+np.sin(np.radians(lat)))/(1-np.sin(np.radians(lat))))/(4*np.pi)
a,b=int(my(80)*4096),int(my(-57)*4096);print(a,b,a/4096,b/4096)
shade(w[a:b],a/4096,4096,22,2816,50,'/tmp/gory.webp')
p=np.load('/tmp/dem_pl.npy');shade(p,75/256,256*128,26,None,45,'/tmp/gory-pl.webp',(500,2300))
