'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const api=require('../core.js');
const root=path.resolve(__dirname,'..');
const load=name=>fs.readFileSync(path.join(root,'examples',name+'.srt'),'utf8');
const sample=name=>api.parse(load(name));
const cues=values=>api.parse(values.map(([from,to,txt],i)=>[String(i+1),api.stamp(from)+' --> '+api.stamp(to),txt].join('\n')).join('\n\n'));
const flags=(d,limits={},reference=null)=>api.inspect(d,limits,reference).results.map(x=>x.flags);

test('sample catches the three intentional changes',()=>{
  const report=api.inspect(sample('practice'),{},sample('original'));
  assert.equal(report.flagged,3);
  assert.deepEqual(report.results.filter(x=>x.flags.length).map(x=>x.index+1),[2,5,6]);
  assert.deepEqual(report.results[1].flags,['fast','timing']);
  assert.deepEqual(report.results[4].flags,['fast','wide']);
  assert.deepEqual(report.results[5].flags,['wide','han']);
  assert.equal(api.inspect(sample('reviewed'),{},sample('original')).flagged,0);
});
test('embedded offline tracks match example files',()=>{
  const sandbox={window:{}};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'sample.js'),'utf8'),sandbox);
  for(const name of ['original','practice','reviewed'])assert.equal(sandbox.window.exampleTracks[name],load(name));
});
test('timecodes have millisecond precision and can exceed 24 hours',()=>{
  assert.equal(api.toMs('02:05.45'),125450);
  assert.equal(api.toMs('100:09:59,007'),360599007);
  assert.equal(api.stamp(360599007),'100:09:59,007');
  for(const value of ['00:60.001','0:90:10,00','a','-01:00:00,000','1:00:00,0001'])assert.equal(api.toMs(value),null);
  for(let n=0;n<500000000;n+=37909)assert.equal(api.toMs(api.stamp(n)),n);
});
test('UTF-8 and UTF-16 with BOM, CRLF and accent composition',()=>{
  const input=load('reviewed').replaceAll('\n','\r\n');
  const bytes=Buffer.from('\uFEFF'+input,'utf16le');
  const little=api.decode(bytes),big=api.decode(Buffer.from(bytes).swap16());
  assert.equal(little,big);
  assert.deepEqual(api.parse(little).cues,sample('reviewed').cues);
  assert.deepEqual(api.parse('\uFEFF'+input),sample('reviewed'));
  assert.throws(()=>api.decode(Uint8Array.from([0xff,0x80])),{code:'encoding'});
  assert.equal(api.length('Việt'.normalize('NFD')),4);
  assert.equal(api.metrics('ế ớ').chars,3);
  if (typeof Intl.Segmenter==='function')assert.equal(api.length('👩‍💻'),1);
});
test('tags and line breaks affect display, never source text',()=>{
  const v='<i>Đợi</i>\n<b>em!</b>';
  assert.deepEqual(api.metrics(v),{chars:6,longest:3,lines:2,hasHan:false});
  assert.equal(api.visible('<v Mai><c.green>Ừ</c> &amp; &lt;3'),'Ừ & <3');
  const doc=cues([[0,3000,v]]);
  assert.equal(api.parse(api.serialize(doc)).cues[0].text,v);
  assert.ok(api.metrics('Ga 站').hasHan);
  assert.ok(!api.metrics('Chị đợi em').hasHan);
});
test('SRT ID and WebVTT metadata, settings, timestamps survive round-trip',()=>{
  const raw='WEBVTT - preview\nLanguage: vi\n\nNOTE test\nOnly a note\n\nSTYLE\n::cue { color: white }\n\nREGION\nid:top\n\nabc\n00:01.100 --> 00:03.400 line:20% align:start\n<v Mai>Chờ em\n\n00:05.000 --> 00:08.000\nEm đến rồi.';
  const doc=api.parse(raw);assert.equal(doc.format,'vtt');assert.equal(doc.cues.length,2);
  assert.deepEqual(api.parse(api.serialize(doc)),doc);
  assert.match(api.serialize(doc),/NOTE test/);assert.match(api.serialize(doc),/align:start/);
  const s=api.parse('43\n12:23:59,100 --> 12:24:01,000\nXin chào\n');
  assert.equal(api.parse(api.serialize(s)).cues[0].id,'43');
  assert.match(api.serialize(api.parse('00:00:00,000 --> 00:00:02,000\nA')),/^1\n/);
});
test('malformed input always reports an error and does not drop blocks',()=>{
  for(const input of ['WEBVTT\n','\n\n','WEBVTT\n\nNOTE ok'])assert.throws(()=>api.parse(input),{code:'empty'});
  assert.throws(()=>api.parse('1\n00:00:75,000 --> 00:00:80,000\nX'),{code:'timestamp',line:2});
  assert.throws(()=>api.parse(load('reviewed')+'\n\nunrecognized block'),{code:'timestamp'});
  assert.throws(()=>api.parse('00:10.000 --> 00:11.000\nA\n2\n00:11.000 --> 00:14.000\nB'),{code:'separator'});
  assert.throws(()=>api.parse('1\n00:01.000 --> 00:02.000\n'+'A'.repeat(16385)),{code:'long'});
  assert.throws(()=>api.parse('\0binary'),{code:'encoding'});
  assert.throws(()=>api.parse('A'.repeat(api.maxSize+1)),{code:'size'});
});
test('flags overlaps on both sides, nested and unordered cues, allows touching',()=>{
  const d=cues([[0,9000,'A'],[2000,4000,'B'],[1000,2000,'C'],[5000,7000,'D'],[9000,12000,'E']]);
  assert.deepEqual(flags(d),[['overlap'],['overlap'],['overlap','order'],['overlap'],[]]);
  assert.deepEqual(flags(cues([[0,1000,'1'],[1000,2000,'2']])),[[],[]]);
});
test('duration, blank, length, lines and speed checks respect limits',()=>{
  assert.deepEqual(flags(cues([[1200,1200,'a'],[2000,1500,'xyz'],[3000,3500,''],[4000,5000,'a\nb\nc']])),
    [['duration'],['duration'],['blank','short'],['lines']]);
  assert.deepEqual(flags(cues([[0,1000,'12345'],[1000,2000,'123456']] ),{maxCps:5,maxChars:5}),[[],['fast','wide']]);
  assert.deepEqual(flags(cues([[0,2000,'等你']] ),{scanHan:false}),[[]]);
});
test('comparison uses order rather than ID, including missing and extra cues',()=>{
  const a=cues([[0,1500,'A'],[2000,4000,'B']]),b=cues([[0,1500,'X']]); b.cues[0].id='4';
  assert.equal(api.inspect(b,{},a).missing,1);
  assert.deepEqual(flags(a,{},b),[[],['extra']]);b.cues[0].end=1499;
  assert.deepEqual(flags(b,{},a),[['timing']]);
  assert.match(api.csv(b,api.inspect(b,{},a)),/2,,,,,,,,missing/);
});
test('line break suggestion respects word boundaries, markup, and character limits',()=>{
  const wrapped=api.wrap('Chị đang đợi em ở sân ga số hai.',18);
  assert.equal(wrapped.replace('\n',' '),'Chị đang đợi em ở sân ga số hai.');
  assert.ok(api.metrics(wrapped).longest<=18);
  assert.equal(api.wrap('khôngthểngắt',4),null);
  assert.equal(api.wrap('<i>Đợi em</i>',5),null);
});
test('CSV contains no original text or spreadsheet formulas',()=>{
  const d=cues([[0,2000,'=1+2'],[2000,4000,'<img src=x>']]);
  const csv=api.csv(d,api.inspect(d));
  assert.doesNotMatch(csv,/img|1\+2/);assert.equal(csv.trim().split('\r\n').length,3);
  assert.ok(csv.trim().split('\r\n').every(r=>r.split(',').length===9));
});
test('CLI signals review, clean and invalid inputs with separate exit codes',()=>{
  const run=(...args)=>spawnSync(process.execPath,['cli.cjs',...args],{cwd:root,encoding:'utf8'});
  const dirty=run('examples/practice.srt','--source','examples/original.srt','--json');
  assert.equal(dirty.status,1);assert.equal(JSON.parse(dirty.stdout).flagged,3);
  const clean=run('examples/reviewed.srt','--csv');
  assert.equal(clean.status,0);assert.match(clean.stdout,/duration_ms/);
  assert.equal(run('--max-cps','-1').status,2);
  assert.equal(run('missing-file.srt').status,2);
});
