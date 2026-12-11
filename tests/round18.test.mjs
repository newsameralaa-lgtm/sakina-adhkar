import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {serve,launch,openApp,sleep} from './helpers.mjs';

const counts=[1,3,3,3,1,1,1,4,1,3,7,1,1,3,3,1,1,1,3,1,3,1,100,100,100,100,100,100,10,1,3,1];
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const migration=html.match(/\(function\(\)\{try \{\n  var PK="sakina\.progress\.v3"[\s\S]*?\}\)\(\);/u)?.[0];
const PK='sakina.progress.v3',FK='sakina.favs.v1',DONE='sakina.mig.morning32',PEN=DONE+'.pending';
const srv=await serve(),browser=await launch();
test.after(async()=>{await browser.close();await srv.close();});

test('32 ordered cards each, optional personal counts, and previously available variants retained',async()=>{
  const ctx=await browser.createBrowserContext();
  try {
    const {page,errors}=await openApp(ctx,srv.url);
    const data=await page.evaluate(()=>[26,27,92,133,134,135].map(id=>window.__SK_CH.find(c=>c.id===id).items));
    for(const list of data.slice(0,2)){assert.deepEqual(list.map(x=>x.count),counts);assert.equal(list[30].text,data[2][0].text);assert.match(list[30].optional,/شخصي/);assert.match(list[31].optional,/قيام الليل/);assert.doesNotMatch(list[28].ref,/شفاع/);}
    assert.match(data[0][18].text,/أَصْبَحْتُ/);assert.match(data[1][18].text,/أَمْسَيْتُ/);assert.match(data[1][18].ref,/ليس اقتباسًا حرفيًا/);
    assert.match(data[1][21].optional,/بعد صلاة الفجر/);assert.match(data[1][20].optional,/الرواية في الصباح/);
    const raw=html.slice(html.indexOf('var SKBENEFIT=')+'var SKBENEFIT='.length);
    const benefits=JSON.parse(raw.slice(0,raw.indexOf(';function zp(')));
    assert.deepEqual(Object.entries(benefits).filter(([,v])=>v.includes('أدركته شفاعتي')).map(([k])=>k),['134:0','134:1']);
    for(const i of [0,1]){assert.match(benefits['134:'+i],/حين يصبح عشرًا، وحين يمسي عشرًا، أدركته شفاعتي يوم القيامة/);assert.match(benefits['134:'+i],/رواية مختلف في ثبوتها:.*صِدِّيق خان.*الألباني.*الشخصي/);assert.match(data[4][i].ref,/أبي الدرداء.*ابن أبي عاصم.*٦١.*فتاوى صِدِّيق خان.*٣٣٩.*السلسلة الضعيفة.*٥٧٨٨/);assert.match(data[4][i].historyLabel,i===0?/الصباح/:/المساء/);}
    assert.deepEqual(data[3].map(x=>x.count),[10,10]);assert.deepEqual(data[4].map(x=>x.count),[10,10]);assert.deepEqual(data[5].map(x=>x.count),[3]);assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
});

test('32-card migration retries converge at each interrupted write and preserve distinct counters and favorites',()=>{
  assert(migration);
  const states=new Map([['sakina.mig.split44','1'],[PK,JSON.stringify({v:44,date:'2026-12-10',counts:{'26:19':4,'26:20':59,'26:24':2,'27:19':8,'27:21':2,'27:22':3,'24:3':1}})],[FK,JSON.stringify(['26:19',{chapter:27,index:21},'26:20','27:19','26:24',{chapter:27,idx:22}])]]);
  for(const fault of [PEN,PK,FK,'remove']){
    const d=new Map(states);let interrupted=false;
    const run=fail=>vm.runInNewContext(migration,{localStorage:{getItem:k=>d.get(k)??null,setItem(k,v){if(fail&&k===fault){interrupted=true;throw Error('interrupted');}d.set(k,v);},removeItem(k){if(fail&&fault==='remove'){interrupted=true;throw Error('interrupted');}d.delete(k);}}});
    run(true);assert(interrupted);run(false);assert.equal(JSON.parse(d.get(PK)).adhkarSchema,45);assert.equal(JSON.parse(d.get(FK)).schema,45);assert(!d.has(PEN));
    assert.deepEqual(JSON.parse(d.get(PK)).counts,{'133:0':4,'26:27':59,'134:0':2,'133:1':8,'135:0':2,'134:1':3,'24:3':1});
    assert.deepEqual(JSON.parse(d.get(FK)).items,['133:0',{chapter:135,index:0},'26:27','133:1','134:0',{chapter:134,idx:1}]);
    const before=JSON.stringify([...d]);run(false);assert.equal(JSON.stringify([...d]),before);
  }
});

test('320px: #32 scroll stays inside the arch, reaches the final words, and leaves controls fixed',async()=>{
  const ctx=await browser.createBrowserContext();
  try {
    const today=new Date();const date=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const store={[PK]:{v:44,adhkarSchema:45,date,counts:Object.fromEntries(counts.slice(0,31).map((n,i)=>['26:'+i,n]))},'sakina.mig.split44':1,[DONE]:1};
    const {page,errors}=await openApp(ctx,srv.url,{width:320,height:690,dpr:1,store});
    await page.evaluate(()=>window.__skNav('chapter',26));
    await page.waitForSelector('.sk-dhikr');
    const cur=await page.$eval('.sk-session',e=>+e.dataset.skItem);
    for(let i=cur;i<31;i++)await page.evaluate(()=>[...document.querySelectorAll('.sk-actions .sk-link')].find(e=>e.textContent==='التالي').click());
    await page.waitForSelector('.sk-arch[data-more-below="1"]',{timeout:5000});
    const geo=()=>page.evaluate(()=>{const a=document.querySelector('.sk-arch'),s=a.querySelector('.sk-arch-body'),r=a.getBoundingClientRect(),v=s.getBoundingClientRect();return {counter:document.querySelector('.sk-orb').getBoundingClientRect().top,footer:document.querySelector('.sk-actions').getBoundingClientRect().top,topInset:v.top-r.top,leftInset:v.left-r.left,rightInset:r.right-v.right,x:v.x+v.width/2,y:v.y+v.height/2,scroll:s.scrollTop,cue:a.dataset.moreBelow};});
    const before=await geo();assert.equal(before.scroll,0);assert(before.topInset>=95&&before.leftInset>=20&&before.rightInset>=20);
    await page.mouse.move(before.x,before.y);await page.mouse.wheel({deltaY:950});await sleep(220);
    const after=await geo();assert(after.scroll>0);assert.equal(after.cue,'0');assert.equal(after.counter,before.counter);assert.equal(after.footer,before.footer);
    assert(await page.$eval('.sk-dhikr',e=>{const last=e.lastChild,r=new Range();r.setStart(last,last.length-14);r.setEnd(last,last.length);const b=r.getBoundingClientRect(),s=e.closest('.sk-arch-body').getBoundingClientRect();return b.top>=s.top&&b.bottom<=s.bottom;}));
    assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
});

async function readLayout(page){
  return page.evaluate(()=>[JSON.parse(localStorage.getItem('sakina.progress.v3')),JSON.parse(localStorage.getItem('sakina.favs.v1'))]);
}

test('actual v43-shaped data migrates through both steps and still cannot replay after a normal tap and favorite write',async()=>{
  const ctx=await browser.createBrowserContext();
  try {
    const t=new Date(),date=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
    const oldCounts={'26:16':20,'26:17':4,'26:18':41,'26:19':1,'27:17':3,'27:18':9,'27:19':2,'27:20':8,'28:2':1};
    const oldFavs=['26:16','26:18',{chapter:26,index:19},'27:18',{chapter:27,idx:19},'27:20','28:2'];
    const {page,errors}=await openApp(ctx,srv.url,{store:{[PK]:{date,counts:oldCounts},[FK]:oldFavs}});
    assert.deepEqual(await readLayout(page),[
      {date,v:44,adhkarSchema:45,counts:{'26:23':20,'133:0':4,'26:27':41,'26:20':1,'133:1':3,'27:22':9,'135:0':2,'134:1':8,'28:4':1}},
      {schema:45,items:['26:23','26:27',{chapter:26,index:20},'27:22',{chapter:135,idx:0},'134:1','28:4']},
    ]);
    await page.evaluate(()=>window.__skNav('chapter',26));await page.waitForSelector('.sk-session[data-sk-chapter="26"]');
    for(let ix=0;ix<20;ix++)await page.evaluate(()=>[...document.querySelectorAll('.sk-actions .sk-link')].find(x=>x.textContent==='التالي').click());
    await page.waitForSelector('.sk-session[data-sk-item="20"]');
    await page.click('.sk-orb.is-wird');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('sakina.progress.v3')).counts['26:20']===2);
    await page.evaluate(()=>window.__skFavToggle(26,21,null));
    const after=await readLayout(page);assert.equal(after[0].adhkarSchema,45);assert.equal(after[1].schema,45);assert(after[1].items.includes('26:21'));
    await page.evaluate(()=>['sakina.mig.split44','sakina.mig.split44.favs','sakina.mig.morning32','sakina.mig.morning32.pending'].forEach(k=>localStorage.removeItem(k)));
    // openApp's seed callback would write the legacy fixtures again on reload;
    // use a second page in the same context to read the real persisted writes.
    const fresh=await openApp(ctx,srv.url);assert.deepEqual(await readLayout(fresh.page),after);
    assert.deepEqual([...errors,...fresh.errors],[]);
  }finally{await ctx.close();}
});

test('legacy review-complete payload is stamped without a second remap; backup accepts stamped favorites',async()=>{
  const ctx=await browser.createBrowserContext();
  try {
    const p={v:44,date:'2026-12-10',counts:{'26:20':2,'26:27':41,'27:22':9}};const f=['26:20','26:27',{chapter:27,index:22}];
    const {page}=await openApp(ctx,srv.url,{store:{[PK]:p,[FK]:f,[DONE]:1,'sakina.mig.split44':1}});
    assert.deepEqual(await readLayout(page),[{...p,adhkarSchema:45},{schema:45,items:f}]);
    assert(await page.evaluate(()=>window.__skBackup.valueOk('sakina.favs.v1',localStorage.getItem('sakina.favs.v1'))));
    assert(await page.evaluate(()=>window.__skBackup.valueOk('sakina.favs.v1','["26:1"]')));
  }finally{await ctx.close();}
});
