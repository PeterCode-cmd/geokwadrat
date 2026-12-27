const fs=require('fs'),T=require('topojson-server'),S=require('topojson-simplify');
const L=f=>JSON.parse(fs.readFileSync('/tmp/ne10/'+f+'.geojson')).features;
const land=L('ne_10m_admin_0_countries_ukr').filter(f=>f.properties.ADM0_A3!=='ATA');
let t=T.topology({c:{type:'FeatureCollection',features:land.map(f=>({type:'Feature',properties:{a:f.properties.ADM0_A3},geometry:f.geometry}))}},2e5);
t=S.presimplify(t,S.planarTriangleArea);const min=+process.argv[2]||4e-5;t=S.simplify(t,min);t=S.filter(t,S.filterWeight(t,8e-5));
// absolute 1/200 degree
const K=200,{scale:s,translate:r}=t.transform||{scale:[1,1],translate:[0,0]};
const arcs=t.arcs.map(a=>{let x=0,y=0;const p=a.map(q=>{if(t.transform){x+=q[0];y+=q[1];return[x*s[0]+r[0],y*s[1]+r[1]]}return q});return p.map(q=>[Math.round(q[0]*K),Math.round(q[1]*K)])});
const use=new Array(arcs.length).fill(0),out=[];
for(const g of t.objects.c.geometries){const R=g.type==='Polygon'?g.arcs:g.type==='MultiPolygon'?g.arcs.flat():[];R.flat().forEach(i=>use[i<0?~i:i]++);out.push([g.properties.a,R])}
const enc=p=>{const o=[p[0][0],p[0][1]];let l=p[0];for(let i=1;i<p.length;i++){const q=p[i];if(q[0]===l[0]&&q[1]===l[1]&&i<p.length-1)continue;o.push(q[0]-l[0],q[1]-l[1]);l=q}return o};
const lines=(files,rank)=>{const a=[];for(const f of files)for(const e of L(f)){const p=e.properties,g=e.geometry;if(!g)continue;const z=p.min_zoom??p.scalerank??9;for(const c of g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[]){let l=0;for(let i=1;i<c.length;i++)l+=Math.hypot(c[i][0]-c[i-1][0],c[i][1]-c[i-1][1]);if(f.includes('north_america')&&(z>=7||z>=6&&l<.9))continue;a.push([z,c])}}return a};
const dp=(p,e)=>{if(p.length<3)return p;const k=new Uint8Array(p.length);k[0]=k[p.length-1]=1;const st=[[0,p.length-1]];while(st.length){const[a,b]=st.pop();let m=0,j=0;const dx=p[b][0]-p[a][0],dy=p[b][1]-p[a][1],l=Math.hypot(dx,dy)||1e-9;for(let i=a+1;i<b;i++){const d=l<1e-8?Math.hypot(p[i][0]-p[a][0],p[i][1]-p[a][1]):Math.abs((p[i][0]-p[a][0])*dy-(p[i][1]-p[a][1])*dx)/l;if(d>m){m=d;j=i}}if(m>e){k[j]=1;st.push([a,j],[j,b])}}return p.filter((_,i)=>k[i])};
const riv=lines(['ne_10m_rivers_lake_centerlines','ne_10m_rivers_europe','ne_10m_rivers_north_america','ne_10m_rivers_australia']).map(([z,c])=>[Math.round(z*10)/10,enc(dp(c,.008).map(q=>[Math.round(q[0]*K),Math.round(q[1]*K)]))]).filter(r=>r[1].length>4);
const lak=[];for(const f of['ne_10m_lakes','ne_10m_lakes_europe','ne_10m_lakes_north_america','ne_10m_lakes_australia'])for(const e of L(f)){const p=e.properties,g=e.geometry;if(!g)continue;for(const R of g.type==='Polygon'?[g.coordinates]:g.coordinates){const o=R.map(c=>enc(dp(c.slice(0,-1),.006).map(q=>[Math.round(q[0]*K),Math.round(q[1]*K)]))).filter(r=>r.length>6);if(o.length)lak.push([Math.round((p.min_zoom??p.scalerank??9)*10)/10,o])}}
riv.sort((a,b)=>a[0]-b[0]);lak.sort((a,b)=>a[0]-b[0]);
const o={k:K,arcs:arcs.map(enc),coast:use.map(n=>n<2?1:0).join(''),land:out,rivers:riv,lakes:lak},js=JSON.stringify(o);fs.writeFileSync('/tmp/szczegoly.json',js);
const z=require('zlib');for(const k in o)console.log(k,Math.round(z.gzipSync(JSON.stringify(o[k])).length/1024)+' KB gz',o[k].length);console.log('razem',js.length>>10,z.gzipSync(js).length>>10);
const h={};riv.forEach(r=>h[Math.floor(r[0])]=(h[Math.floor(r[0])]||0)+1);console.log('rzeki',h);
