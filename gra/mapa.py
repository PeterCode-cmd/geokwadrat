import json
L=lambda f:json.load(open(f+'.geojson'))['features']
def rings(g):
    if g is None:return []
    t,c=g['type'],g['coordinates']
    return c if t in('Polygon','MultiLineString') else [r for p in c for r in p] if t=='MultiPolygon' else [c] if t=='LineString' else []
def enc(r,k,minn=3):
    o=[];last=None
    for p in r:
        q=(round(p[0]*k),round(p[1]*k))
        if q!=last:o.append(q);last=q
    if len(o)<minn:return None
    f=[*o[0]]
    for a,b in zip(o,o[1:]):f+=[b[0]-a[0],b[1]-a[1]]
    return f
BOX=(11,46.5,27,57.5)
inb=lambda p:BOX[0]<=p[0]<=BOX[2] and BOX[1]<=p[1]<=BOX[3]
def near(r):
    if not any(map(inb,r)):return None
    return [p for i,p in enumerate(r) if inb(p) or i%25==0]
out={}
U={f['properties']['ADM0_A3']:f for f in L('ne_10m_admin_0_countries_ukr')}
big=lambda r:max(p[0] for p in r)-min(p[0] for p in r)>.25
out['world']=[[f['properties']['ADM0_A3'],[e for r in rings((U[f['properties']['ADM0_A3']] if f['properties']['ADM0_A3'] in('UKR','RUS') else f)['geometry']) if big(r) or f['properties']['ADM0_A3'] not in('UKR','RUS') if (e:=enc(r,50))]] for f in L('ne_50m_admin_0_countries')]
out['lands']=[[round(f['properties']['LABEL_X'],2),round(f['properties']['LABEL_Y'],2),f['properties']['NAME_PL'],f['properties']['LABELRANK'],f['properties']['NAME_EN']] for f in L('ne_50m_admin_0_countries') if f['properties'].get('NAME_PL') and f['properties']['LABELRANK']<=6]
out['lakes']=[e for f in L('ne_50m_lakes') if f['properties']['scalerank']<=3 for r in rings(f['geometry'])[:1] if (e:=enc(r,50))]
out['rivers']=[e for f in L('ne_50m_rivers_lake_centerlines') if f['properties']['scalerank']<=4 for r in rings(f['geometry']) if (e:=enc(r,50,2))]
out['near']=[[f['properties']['ADM0_A3'],[e for r in rings(f['geometry']) if (n:=near(r)) and (e:=enc(n,400))]] for f in L('ne_10m_admin_0_countries')]
out['near']=[c for c in out['near'] if c[1]]
out['voiv']=[e for f in L('ne_10m_admin_1_states_provinces') if f['properties']['adm0_a3']=='POL' for r in rings(f['geometry']) if (e:=enc(r,400))]
out['nearLakes']=[e for n in('ne_10m_lakes','ne_10m_lakes_europe') for f in L(n) for r in rings(f['geometry'])[:1] if (q:=near(r)) and (e:=enc(q,400))]
out['nearRivers']=[e for n in('ne_10m_rivers_lake_centerlines','ne_10m_rivers_europe') for f in L(n) for r in rings(f['geometry']) if any(map(inb,r)) and (e:=enc([p for p in r if inb(p)],400,2))]
c=[]
for f in L('ne_10m_populated_places'):
    p=f['properties'];n=p.get('NAME_PL') or p['NAME']
    if p['SCALERANK']<=6 or p['MIN_ZOOM']<=5.2:c.append([round(p['LONGITUDE'],2),round(p['LATITUDE'],2),n,round(p['MIN_ZOOM'],1),1 if p['FEATURECLA'].startswith('Admin-0 cap') else 0,p['ADM0_A3'],p.get('NAME_EN') or p['NAME']])
c.sort(key=lambda q:(q[3],-q[4]));out['cities']=c
drop=set('Mokotów|Praga Południe|Ursynów|Wola|Bielany|Śródmieście|Targówek|Bemowo|Ochota|Praga Północ|Białołeka|Fordon|Wawer|Żoliborz|Ursus|Włochy|Rembertów|Wesoła|Wilanów|Gierłoż|Cieplice Śląskie Zdrój'.split('|'))
fix={'Warsaw':'Warszawa','Bielsko-Biala':'Bielsko-Biała','Jastrzębie Zdrój':'Jastrzębie-Zdrój','Jelcz Laskowice':'Jelcz-Laskowice'}
t=[[a,b,fix.get(n,n),p] for a,b,n,p in json.load(open('towns.json')) if n not in drop]
t.sort(key=lambda q:-q[3]);out['towns']=t
s=json.dumps(out,ensure_ascii=False,separators=(',',':'));open('../ui/gra/mapa.json','w').write(s)
print(len(s),{k:(len(v),len(json.dumps(v,separators=(',',':')))) for k,v in out.items()});print(t[:4],c[:3],len(out['near']))
