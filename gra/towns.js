const c=require('/home/claude/ne/np/node_modules/all-the-cities').filter(c=>c.country==='PL'&&c.population>=2500&&/^PPL(A|C|A2|A3)?$/.test(c.featureCode));
const o=c.map(x=>[+x.loc.coordinates[0].toFixed(3),+x.loc.coordinates[1].toFixed(3),x.name,x.population]).sort((a,b)=>b[3]-a[3]);
require('fs').writeFileSync('/home/claude/ne/towns.json',JSON.stringify(o));console.log(o.length,o.map(x=>x[2]).slice(0,400).join(', '))
