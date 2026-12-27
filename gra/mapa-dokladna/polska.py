import json,math,collections
from shapely.geometry import LineString,Polygon,shape,box,MultiLineString
from shapely.ops import unary_union,linemerge
from shapely import make_valid,set_precision
A=json.load(open('/tmp/wody.json'))
P=[shape(f['geometry']) for f in json.load(open('/tmp/ne10/ne_10m_admin_0_countries_ukr.geojson'))['features'] if f['properties']['ADM0_A3']=='POL'][0];PB=P.buffer(.02)
K=1000
# rivers: pieces of one name that touch are one river
g=collections.defaultdict(list)
for c,s,n,t,L in A:
    if c in('river','canal') and 'Line' in t:
        for l in L:
            if len(l)>1: g[n or ''].append(LineString([(round(a,4),round(b,4)) for a,b in l]))
km=lambda l:l.length*111*math.cos(math.radians(52))**.5
R=[]
for n,l in g.items():
    if not n: continue
    u=unary_union([x.buffer(.004,quad_segs=1) for x in l]);parts=list(u.geoms) if hasattr(u,'geoms') else [u]
    for q in parts:
        m=unary_union([x for x in l if q.intersects(x)]);m=linemerge(m) if m.geom_type=='MultiLineString' else m
        if km(m)<22: continue
        m=m.intersection(PB)
        if m.is_empty or km(m)<4: continue
        R.append((km(m),n,m))
R.sort(key=lambda r:-r[0]);print(len(R),[(r[1],round(r[0])) for r in R[:25]])
# lakes
W=[]
for c,s,n,t,L in A:
    if c in('lake','reservoir','water','lagoon') and 'Polygon' in t:
        for r in L:
            if len(r)>3:
                x=Polygon(r); 
                if x.area*111*68>.03: W.append(make_valid(x))
u=unary_union([w.buffer(.0004) for w in W]).buffer(-.0004);J=[x for x in u.geoms if x.area*111*68>.7 and x.representative_point().within(PB)];J.sort(key=lambda x:-x.area);print(len(J),[round(x.area*7548) for x in J[:12]])
enc=lambda c,k:(lambda q:[q[0][0],q[0][1]]+[v for a,b in zip(q,q[1:]) if a!=b for v in(b[0]-a[0],b[1]-a[1])])([(round(x*k),round(y*k)) for x,y in c])
rank=lambda v,t:next(i for i,q in enumerate(t) if v>=q)
rivers=[]
for l,n,m in R:
    k=rank(l,(250,120,60,0))
    m=m.simplify(.0025)
    for x in(m.geoms if hasattr(m,'geoms') else [m]):
        if x.geom_type=='LineString' and km(x)>1.2:
            e=enc(x.coords,K)
            if len(e)>3: rivers.append([k,e])
lakes=[]
for x in J:
    x=x.simplify(.0012)
    for y in (x.geoms if hasattr(x,'geoms') else [x]):
        if y.geom_type=='Polygon': e=enc(y.exterior.coords,K); lakes.append([rank(y.area*7548,(20,6,2,0)),e]) if len(e)>7 else 0
# the rest of the box keeps the rivers of Natural Earth
m=json.load(open('ui/gra/mapa.json'))
def dec(r,k): 
    x,y=r[0],r[1];o=[(x/k,y/k)]
    for i in range(2,len(r),2): x+=r[i];y+=r[i+1];o.append((x/k,y/k))
    return o
out=[]
for r in m['nearRivers']:
    d=LineString(dec(r,400)).difference(P.buffer(.01))
    for x in(d.geoms if hasattr(d,'geoms') else [d]):
        if x.geom_type=='LineString' and x.length>.03: out.append(enc(x.coords,400))
nl=[r for r in m['nearLakes'] if not Polygon(dec(r,400)).buffer(0).representative_point().within(P)]
o=dict(k=K,rivers=sorted(rivers,key=lambda r:r[0]),lakes=lakes,out=out,outLakes=nl);s=json.dumps(o,separators=(',',':'));open('/tmp/woda-pl.json','w').write(s)
import gzip;print(len(rivers),len(lakes),len(out),len(s)>>10,'KB',len(gzip.compress(s.encode()))>>10,'KB gz',collections.Counter(r[0] for r in rivers),collections.Counter(r[0] for r in lakes))
