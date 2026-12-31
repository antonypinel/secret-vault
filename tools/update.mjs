// Secret Vault: rebuilds data.json from freshly read records and cures. It refuses to write anything doubtful.
// node update.mjs plan data.json                          lists the FH Garage pages to read next (oldest first)
// node update.mjs build data.json names.json records.txt cures.txt out.json [--reset]
// records.txt: "#discipline|N" with the site's own count, then discipline|circuit|class|time|driver|car
// cures.txt:   "#slug|YYYY-MM-DD" (collection date), then class|car|times in top 100|best rank|tune code|creator   ("-" when absent)
import fs from 'fs';
const [,,cmd,...a]=process.argv,read=f=>fs.readFileSync(f,'utf8'),json=f=>JSON.parse(read(f)),die=m=>{console.error('STOP: '+m);process.exit(1)};
const CL=['R','S2','S1','A','B','C','D'],DISC=['road','street','touge','dirt','cross-country','drag'];
const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),lines=f=>read(f).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
const surf=d=>d==='dirt'||d==='cross-country'?d:'road';
if(cmd==='plan'){const d=json(a[0]);for(const[s,t]of Object.entries(d.cured).sort((x,y)=>x[1].localeCompare(y[1])).slice(0,12))console.log(s,t);process.exit()}
if(cmd!=='build')die('use plan or build');
const old=json(a[0]),names=json(a[1]),errs=[],track={},car={},reset=a.includes('--reset');
for(const[d,n,s]of names.tracks)track[d+'|'+norm(n)]=[d,n,s];for(const k in names.cars)car[norm(k)]=names.cars[k];
const carKey=x=>car[norm(x)]||(errs.push('unknown car "'+x+'": add it to names.json (cars) and to data.json (cars)'),null);
const want={},got={},recs=[],seen=new Set();
for(const l of lines(a[2])){if(l[0]==='#'){const[d,n]=l.slice(1).split('|');want[d]=+n;continue}
 const p=l.split('|').map(s=>s.trim());if(p.length!==6){errs.push('bad line: '+l);continue}
 const d=p[0].toLowerCase().replace(' ','-'),t=track[d+'|'+norm(p[1])],c=p[2].toUpperCase();got[d]=(got[d]||0)+1;
 if(!t){errs.push('unknown circuit: '+p[0]+' '+p[1]);continue}if(!CL.includes(c))errs.push('bad class: '+l);if(!/^\d{1,2}:\d{2}\.\d{3}$/.test(p[3]))errs.push('bad time: '+l);if(!/^VSM /.test(p[4]))errs.push('not VSM: '+l);
 const id=d+'/'+c+'/'+t[2];if(seen.has(id))errs.push('twice: '+id);seen.add(id);recs.push({d,n:t[1],s:t[2],c,t:p[3].replace(/^0(?=\d:)/,''),p:p[4].slice(4),car:carKey(p[5])})}
for(const d of DISC)if(want[d]===undefined)errs.push('no count for '+d);else if(want[d]!==(got[d]||0))errs.push(`${d}: site says ${want[d]}, file has ${got[d]||0}`);
const cures={},cured={...old.cured},tunes={...old.tunes};let slug;
if(fs.existsSync(a[3]))for(const l of lines(a[3])){if(l[0]==='#'){const[s,t]=l.slice(1).split('|');if(!names.tracks.some(x=>x[2]===s))errs.push('unknown page: '+s);if(!/^\d{4}-\d\d-\d\d$/.test(t))errs.push('bad date: '+l);slug=s;cures[s]={};cured[s]=t;continue}
 const p=l.split('|').map(s=>s.trim()),c=(p[0]||'').split(' ')[0].toUpperCase();if(p.length!==6||!CL.includes(c)){errs.push('bad cure line: '+l);continue}
 const code=p[4].replace(/\D/g,'');if(code&&code.length!==9)errs.push('bad code: '+l);if(code&&p[5]!=='-')tunes[code]=p[5];
 (cures[slug][c]??=[]).push({name:p[1],n:+p[2]||0,best:+p[3].replace('#','')||0,code})}
const prev={};for(const b of old.boards)prev[b.d+'/'+b.c+'/'+b.s]=b;
const pool={};for(const b of old.boards)for(const[k,c]of[[b.car,b.code],[b.alt,b.altCode]])if(k&&c)((pool[surf(b.d)+b.c+k]??={})[c]??=0,pool[surf(b.d)+b.c+k][c]++);
const usual=(d,c,k)=>Object.entries(pool[surf(d)+c+k]||{}).sort((x,y)=>y[1]-x[1])[0]?.[0]||'';
const boards=recs.map(r=>{const was=prev[r.d+'/'+r.c+'/'+r.s],base={d:r.d,n:r.n,s:r.s,c:r.c,t:r.t,p:r.p,car:r.car},m=cures[r.s]?.[r.c];
 if(m){const l=m.map(x=>({...x,k:car[norm(x.name)]})).sort((x,y)=>y.n-x.n),own=l.find(x=>x.k===r.car),top=l.find(x=>x.k&&x.n);base.code=own?.code||usual(r.d,r.c,r.car);
  if(top&&top.k!==r.car)Object.assign(base,{alt:top.k,altCode:top.code||usual(r.d,r.c,top.k),altTop:top.n,altBest:top.best});else if(own?.n)base.top=own.n;return base}
 if(was&&was.car===r.car)return{...was,...base};return{...base,code:usual(r.d,r.c,r.car)}});
const now={};boards.forEach(b=>now[b.d+'/'+b.c+'/'+b.s]=b);
const purged=Object.keys(prev).filter(k=>!now[k]),fresh=Object.keys(now).filter(k=>!prev[k]),faster=Object.keys(now).filter(k=>prev[k]&&prev[k].t!==now[k].t);
if(!reset&&(purged.length>40||fresh.length>40))errs.push(`${purged.length} purged and ${fresh.length} new: check the source, then use --reset if it is real`);
for(const b of boards)if(b.car&&!old.cars[b.car])errs.push('no display name for car key '+b.car);
if(errs.length)die('\n- '+[...new Set(errs)].join('\n- '));
const cap=a.find(x=>x.startsWith('--captured='))?.slice(11);if(!cap||isNaN(Date.parse(cap)))die('add --captured=2027-01-01T05:18:00Z');if(Date.parse(cap)<Date.parse(old.captured))die('older than the data online');
const infected=new Set(boards.map(b=>b.d+b.s)),clean=names.tracks.filter(t=>!infected.has(t[0]+t[2])).map(t=>[t[0],t[1]]);
const live=new Set(boards.map(b=>b.s)),J=JSON.stringify,cu=Object.fromEntries([...live].sort().map(s=>[s,cured[s]||'2000-01-01'])),used=new Set(boards.flatMap(b=>[b.code,b.altCode]).filter(Boolean));
boards.sort((x,y)=>DISC.indexOf(x.d)-DISC.indexOf(y.d)||names.tracks.findIndex(t=>t[2]===x.s)-names.tracks.findIndex(t=>t[2]===y.s)||CL.indexOf(x.c)-CL.indexOf(y.c));
fs.writeFileSync(a[4],`{\n"captured":${J(new Date(cap).toISOString())},\n"total":${names.tracks.length*7},\n"cars":${J(old.cars)},\n"tunes":${J(Object.fromEntries(Object.entries(tunes).filter(([k])=>used.has(k))))},\n"clean":${J(clean)},\n"cured":${J(cu)},\n"boards":[\n${boards.map(b=>J(b)).join(',\n')}\n]}\n`);
console.log(J({records:boards.length,before:old.boards.length,purged,fresh,faster:faster.length,noTune:boards.filter(b=>!b.code&&!b.altCode).length}));
