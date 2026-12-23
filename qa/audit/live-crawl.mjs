// Live crawl: every URL in sitemap + every internal link/asset found on those pages.
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const BASE='https://digital-execution.cc';
const seen=new Map(); const pages=new Set(); const broken=[]; const queue=[];
const add=(u,from)=>{ u=u.split('#')[0].trim(); if(!u) return; if(u.startsWith('//')) u='https:'+u;
  if(u.startsWith('/')) u=BASE+u;
  if(!u.startsWith(BASE)) { return; }
  if(!seen.has(u)) { seen.set(u,from); queue.push(u); } };
const sm=await (await fetch(BASE+'/sitemap.xml')).text();
const locs=[...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
for(const l of locs) add(l,'sitemap');
const pageList=[...locs];
let n=0;
while(queue.length){
  const u=queue.shift(); n++;
  let res;
  try { res=await fetch(u,{redirect:'manual'}); } catch(e){ broken.push({u,status:'ERR',err:String(e.message),from:seen.get(u)}); continue; }
  const status=res.status;
  if(status>=400||status===0) { broken.push({u,status,from:seen.get(u)}); continue; }
  const ct=res.headers.get('content-type')||'';
  if(status===200 && ct.includes('text/html')){
    pages.add(u);
    const html=await res.text();
    for(const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) add(m[1],u);
  } else { await res.arrayBuffer(); }
}
const out={sitemap_urls:locs.length,checked:seen.size,html_pages:pages.size,broken};
// The report belongs next to this script by default; a machine that wants it
// somewhere else passes a path, so nothing here depends on one checkout location.
const OUT=process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)),'live-crawl.json');
writeFileSync(OUT,JSON.stringify(out,null,1));
console.log('sitemap',locs.length,'checked',seen.size,'html',pages.size,'broken',broken.length);
for(const b of broken) console.log('BROKEN',b.status,b.u,'<-',b.from);
