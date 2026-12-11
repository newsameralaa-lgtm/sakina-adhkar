import {serve, launch} from './helpers.mjs';
const {url,close}=await serve(); const b=await launch(); const p=await b.newPage();
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const read=()=>p.evaluate(()=>{
  const v=JSON.parse(localStorage.getItem('sakina.tasbeeh.v3')||'{}');
  const orb=document.querySelector('.sk-orb.is-big')||document.querySelector('.sk-orb');
  const num=document.querySelector('.sk-orb-num'); const cap=document.querySelector('.sk-orb-cap');
  const figs=document.querySelector('.skx-figs');
  return {count:v.count,target:v.target,rounds:v.rounds,num:num&&num.textContent.trim(),
    cap:cap?cap.textContent.trim():null,
    figs:figs?[...figs.querySelectorAll('.f')].map(f=>f.innerText.replace(/\n/g,' ')):null};
});
const chipTap=async(re)=>{const c=await p.evaluate(t=>{const x=[...document.querySelectorAll('.sk-chip')].find(y=>new RegExp(t).test(y.textContent)); if(!x)return null; const r=x.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),t:x.textContent.trim()};},re); if(c){await p.touchscreen.tap(c.x,c.y); await new Promise(r=>setTimeout(r,900));} return c;};
// case 1: fresh, 5 taps then switch 33 -> 99
await p.goto(url+'/?screen=tasbeeh',{waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,2600));
for(let i=0;i<5;i++){await p.evaluate(()=>window.__skTasTap()); await new Promise(r=>setTimeout(r,120));}
await new Promise(r=>setTimeout(r,300));
const s1=await read();
const c99=await chipTap('٩٩'); const s2=await read();
// case 2: mid-cycle 40/99 -> 33 should carry a whole cycle into rounds
await p.evaluate(()=>localStorage.setItem('sakina.tasbeeh.v3',JSON.stringify({text:'سبحان الله',target:99,count:40,rounds:2})));
await p.reload({waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,2600));
const s3=await read();
const c33=await chipTap('٣٣'); const s4=await read();
// case 3: بلا حد keeps the count too
const c0=await chipTap('بلا حد'); const s5=await read();
await p.screenshot({path:'/downloads/audit/m53.png'});
console.log(JSON.stringify({s1,s2,c99,s3,s4,c33,s5,c0,errs:errs.slice(0,3)}));
await b.close(); await close();
