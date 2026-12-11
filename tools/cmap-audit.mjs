/* فحص cmap: لكل صفحة، الأكواد اللي مش موجودة في خط الصفحة نفسها.
   بيقرا ملف الـwoff2 (فك brotli) ويستخرج جدول cmap (صيغ 4 و12) ويقارنه
   بأكواد code_v2 الراجعة من api.quran.com لنفس الصفحة.
   التشغيل:  node tools/cmap-audit.mjs 587
   المسح الكامل:  node tools/cmap-audit.mjs --all
   الخروج بكود 1 لو فيه أي صفحة فيها أكواد ناقصة (مناسب لبوابة قبل النشر). */
import zlib from 'node:zlib';
const KNOWN=['cmap','head','hhea','hmtx','maxp','name','OS/2','post','cvt ','fpgm','glyf','loca','prep','CFF ','VORG','EBDT','EBLC','gasp','hdmx','kern','LTSH','PCLT','VDMX','vhea','vmtx','BASE','GDEF','GPOS','GSUB','EBSC','JSTF','MATH','CBDT','CBLC','COLR','CPAL','SVG ','sbix','acnt','avar','bdat','bloc','bsln','cvar','fdsc','feat','fmtx','fvar','gvar','hsty','just','lcar','mort','morx','opbd','prop','trak','Zapf','Silf','Glat','Gloc','Feat','Sill'];
function base128(b,o){let v=0;for(let i=0;i<5;i++){const c=b[o.p++];v=(v<<7)|(c&0x7f);if(!(c&0x80))return v;}throw new Error('b128');}
export function woff2cmap(buf){
  if(buf.toString('latin1',0,4)!=='wOF2') throw new Error('not woff2');
  const numTables=buf.readUInt16BE(12); const totalComp=buf.readUInt32BE(20);
  let off=48; const tabs=[];
  for(let i=0;i<numTables;i++){
    const flags=buf[off++]; const tagIdx=flags&0x3f; const tv=(flags>>6)&0x3;
    let tag; if(tagIdx===63){ tag=buf.toString('latin1',off,off+4); off+=4; } else tag=KNOWN[tagIdx];
    const o={p:off}; const origLen=base128(buf,o); off=o.p;
    let tlen=origLen;
    const transformed = (tag==='glyf'||tag==='loca') ? (tv===0) : (tv!==0);
    if(transformed){ const o2={p:off}; tlen=base128(buf,o2); off=o2.p; }
    tabs.push({tag,len:tlen,orig:origLen});
  }
  const comp=buf.subarray(off,off+totalComp);
  const raw=zlib.brotliDecompressSync(comp);
  let pos=0, cmapBytes=null;
  for(const t of tabs){ if(t.tag==='cmap') cmapBytes=raw.subarray(pos,pos+t.len); pos+=t.len; }
  if(!cmapBytes) throw new Error('no cmap');
  return parseCmap(cmapBytes);
}
function parseCmap(b){
  const n=b.readUInt16BE(2); const cps=new Set(); const seen=new Set();
  for(let i=0;i<n;i++){
    const rec=4+i*8; const pid=b.readUInt16BE(rec), eid=b.readUInt16BE(rec+2), off=b.readUInt32BE(rec+4);
    if(seen.has(off)) continue; seen.add(off);
    const fmt=b.readUInt16BE(off);
    if(fmt===4){
      const segX2=b.readUInt16BE(off+6), seg=segX2/2;
      const endO=off+14, startO=endO+segX2+2, deltaO=startO+segX2, rangeO=deltaO+segX2;
      for(let s=0;s<seg;s++){
        const end=b.readUInt16BE(endO+s*2), start=b.readUInt16BE(startO+s*2);
        const delta=b.readInt16BE(deltaO+s*2), ro=b.readUInt16BE(rangeO+s*2);
        if(start===0xffff) continue;
        for(let c=start;c<=end && c!==0xffff;c++){
          let g;
          if(ro===0) g=(c+delta)&0xffff;
          else { const gi=rangeO+s*2+ro+(c-start)*2; if(gi+1>=b.length) continue; g=b.readUInt16BE(gi); if(g) g=(g+delta)&0xffff; }
          if(g) cps.add(c);
        }
      }
    } else if(fmt===12){
      const groups=b.readUInt32BE(off+12);
      for(let g=0;g<groups;g++){ const o=off+16+g*12; const s=b.readUInt32BE(o), e=b.readUInt32BE(o+4), sg=b.readUInt32BE(o+8);
        for(let c=s;c<=e && c-s<20000;c++) if(sg+(c-s)) cps.add(c); }
    } else if(fmt===0){
      for(let c=0;c<256;c++) if(b[off+6+c]) cps.add(c);
    } else if(fmt===6){
      const first=b.readUInt16BE(off+6), cnt=b.readUInt16BE(off+8);
      for(let c=0;c<cnt;c++) if(b.readUInt16BE(off+10+c*2)) cps.add(first+c);
    }
  }
  return cps;
}
export async function pageCodes(p){
  const r=await fetch('https://api.quran.com/api/v4/verses/by_page/'+p+'?words=true&word_fields=code_v2&per_page=50');
  const d=await r.json(); const s=new Set();
  (d.verses||[]).forEach(v=>(v.words||[]).forEach(w=>{ if(w.char_type_name==='end') return; for(const ch of (w.code_v2||'')) s.add(ch.codePointAt(0)); }));
  return s;
}
export async function fontCmap(p){
  const r=await fetch('https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p'+p+'.woff2');
  if(!r.ok) throw new Error('font '+p+' '+r.status);
  return woff2cmap(Buffer.from(await r.arrayBuffer()));
}
if(process.argv.includes('--all')){
  const bad=[];
  for(let p=1;p<=604;p++){
    const cps=await pageCodes(p), cm=await fontCmap(p);
    const miss=[...cps].filter(c=>!cm.has(c));
    if(miss.length) bad.push({page:p,words:miss.length,first:miss.slice(0,3).map(c=>c.toString(16))});
  }
  console.log(JSON.stringify({pages:604,affected:bad.length,bad},null,1));
  process.exit(bad.length?1:0);
}
if(process.argv[1].endsWith('cmap-audit.mjs')){
  const p=+(process.argv[2]||587);
  const cps=await pageCodes(p), cm=await fontCmap(p);
  const missing=[...cps].filter(c=>!cm.has(c));
  console.log(JSON.stringify({page:p,codes:cps.size,fontGlyphs:cm.size,missing:missing.length,msample:missing.slice(0,8).map(c=>c.toString(16))}));
}
