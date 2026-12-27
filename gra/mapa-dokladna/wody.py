import json,math,urllib.request,concurrent.futures as cf,collections,sys
from pmtiles.reader import Reader
import gzip,mapbox_vector_tile as mvt
R=open('cache/overture_release.txt').read().strip();U=f'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/{R}/base.pmtiles'
def get(o,n):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(U,headers={'Range':f'bytes={o}-{o+n-1}'}),timeout=60).read()
        except Exception as e: err=e
    raise err
r=Reader(get);h=r.header();print(h['min_zoom'],h['max_zoom'])
Z=int(sys.argv[1]);n=2**Z
tx=lambda lon:int((lon+180)/360*n);ty=lambda lat:int((.5-math.log((1+math.sin(math.radians(lat)))/(1-math.sin(math.radians(lat))))/(4*math.pi))*n)
T=[(x,y) for x in range(tx(13.6),tx(24.7)+1) for y in range(ty(55.2),ty(48.7)+1)];print(len(T))
def one(t):
    x,y=t;d=r.get(Z,x,y)
    if not d: return []
    if d[:2]==b'\x1f\x8b': d=gzip.decompress(d)
    m=mvt.decode(d,default_options={'y_coord_down':True}).get('water')
    if not m: return []
    E=m['extent'];o=[]
    for f in m['features']:
        p=f['properties'];g=f['geometry'];c=p.get('class') or p.get('subtype')
        geo=lambda q:((x+q[0]/E)/n*360-180,math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+q[1]/E)/n)))))
        nm=json.loads(p['names']).get('primary') if isinstance(p.get('names'),str) else None
        o.append((c,p.get('subtype'),nm,g['type'],[[list(geo(q)) for q in l] for l in ([g['coordinates']] if g['type']=='LineString' else g['coordinates'] if g['type'] in('MultiLineString','Polygon') else [k for q in g['coordinates'] for k in q] if g['type']=='MultiPolygon' else [])]))
    return o
with cf.ThreadPoolExecutor(8) as p: A=[f for l in p.map(one,T) for f in l]
print(len(A),collections.Counter((a[0],a[3]) for a in A).most_common(20))
json.dump(A,open('/tmp/wody.json','w'))
