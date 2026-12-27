import json
from shapely.geometry import LineString,Polygon,shape
P=[shape(f['geometry']) for f in json.load(open('/tmp/ne10/ne_10m_admin_0_countries_ukr.geojson'))['features'] if f['properties']['ADM0_A3']=='POL'][0]
p='ui/gra/szczegoly.json';d=json.load(open(p));K=d['k'];b=P.buffer(.01)
def dec(r):
    x,y=r[0],r[1];o=[(x/K,y/K)]
    for i in range(2,len(r),2): x+=r[i];y+=r[i+1];o.append((x/K,y/K))
    return o
def enc(c):
    q=[(round(x*K),round(y*K)) for x,y in c];o=[*q[0]]
    for a,e in zip(q,q[1:]):
        if a!=e: o+=[e[0]-a[0],e[1]-a[1]]
    return o
n=0;R=[]
for z,r in d['rivers']:
    l=LineString(dec(r))
    if not l.intersects(b): R.append([z,r]);continue
    n+=1;q=l.difference(b)
    for x in(q.geoms if hasattr(q,'geoms') else [q]):
        if x.geom_type=='LineString' and x.length>.02 and len(e:=enc(x.coords))>3: R.append([z,e])
d['rivers']=R;L=len(d['lakes']);d['lakes']=[[z,l] for z,l in d['lakes'] if not Polygon(dec(l[0])).buffer(0).representative_point().within(P)]
json.dump(d,open(p,'w'),separators=(',',':'));print('rzek w Polsce',n,'jezior',L-len(d['lakes']))
w='ui/gra/woda-pl.json';o=json.load(open(w));o.pop('out',0);o.pop('outLakes',0);json.dump(o,open(w,'w'),separators=(',',':'))
