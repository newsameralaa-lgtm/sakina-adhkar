/* فحص المصحف قبل النشر:
   1) كل آية في ms/<n>.json لازم تكون ظاهرة في الصفحة.
   2) أي كلمة بتترسم بخط صفحة تانية (page_number) لازم خطها يكون متحمّل فعلًا.
   3) مفيش أخطاء JS.
   التشغيل:  node tools/ms-verify.mjs [--all | أرقام صفحات]
   بيخرج بكود 1 لو أي صفحة فشلت (مناسب لبوابة قبل النشر). */
import fs from 'node:fs';
import path from 'node:path';
import {serve, launch} from '../tests/helpers.mjs';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const OWNER=[121,122,123,144,532,533,534,565,568,570,576,584,585,587,588,589,591,592,593,594,595,596,597,598,599];
const args=process.argv.slice(2);
const pages=args.includes('--all')?Array.from({length:604},(_,i)=>i+1):(args.length?args.map(Number):OWNER);
const widths=args.includes('--all')?[390]:[390,320];
const {url,close}=await serve(); const b=await launch(); const bad=[];
for(const W of widths){
  for(const pg of pages){
    const p=await b.newPage(); await p.setViewport({width:W,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const errs=[]; p.on('pageerror',e=>errs.push(e.message));
    await p.goto(url+'/',{waitUntil:'domcontentloaded'});
    await p.evaluate((n)=>{localStorage.clear();localStorage.setItem('sakina.mushaf.last',String(n));localStorage.setItem('sakina.install.hide.v1','1');},pg);
    await p.goto(url+'/?screen=mushaf',{waitUntil:'domcontentloaded'});
    await p.waitForSelector('.sk-ms-paper',{timeout:15000}); await new Promise(r=>setTimeout(r,2600));
    const st=await p.evaluate(()=>{const sp=[...document.querySelectorAll('.sk-ms-ay span[style]')];
      const fams=[...new Set(sp.map(s=>s.style.fontFamily.replace(/"/g,'')))];
      const loaded=[...document.fonts].filter(f=>/skqcf/.test(f.family)&&f.status==='loaded').map(f=>f.family);
      return {notLoaded:fams.filter(f=>!loaded.includes(f)),
        ayahs:[...new Set([...document.querySelectorAll('.sk-ms-ay')].map(a=>a.dataset.s+':'+a.dataset.a))]};});
    const d=JSON.parse(fs.readFileSync(path.join(ROOT,'ms',pg+'.json'),'utf8'));
    const want=d.v.map(v=>v[0]+':'+v[1]);
    const missing=want.filter(k=>!st.ayahs.includes(k));
    if(st.notLoaded.length||missing.length||errs.length) bad.push({W,pg,notLoaded:st.notLoaded,missing:missing.length,errs:errs.slice(0,1)});
    await p.close();
  }
}
await b.close(); await close();
console.log(JSON.stringify({checked:pages.length*widths.length,bad:bad.length,failures:bad.slice(0,10)},null,1));
process.exit(bad.length?1:0);
