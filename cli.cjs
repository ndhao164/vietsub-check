#!/usr/bin/env node
'use strict';
const {readFileSync,statSync} = require('node:fs');
const api=require('./core.js');
const args=process.argv.slice(2);
function usage() {
  console.log('node cli.cjs FILE.srt [--source FILE.srt] [--json | --csv] [--max-cps 17] [--max-chars 42] [--allow-han]');
  console.log('Exit codes: 0 clear, 1 review suggested, 2 input or usage error. Supports SRT and WebVTT.');
}
function read(file) {
  if (!file || !statSync(file).isFile()) throw Error('Expected a subtitle file');
  if (statSync(file).size > api.maxSize) throw Error('Maximum file size is 5 MiB');
  return api.parse(api.decode(readFileSync(file)));
}
function number(raw) {
  const n=Number(raw);
  if(!Number.isFinite(n)||n<=0) throw Error('Expected a positive number');
  return n;
}
function run() {
  if (args.includes('--help')||args.includes('-h')) {usage();return;}
  const settings={};
  let file,source,mode;
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if (arg==='--source') { source=args[++i];if(!source) throw Error('Missing source file'); }
    else if(arg==='--max-cps') settings.maxCps=number(args[++i]);
    else if(arg==='--max-chars') settings.maxChars=number(args[++i]);
    else if(arg==='--allow-han') settings.scanHan=false;
    else if(arg==='--csv'||arg==='--json') {
      if(mode) throw Error('Choose one output format');
      mode=arg;
    } else if(!arg.startsWith('-')&&!file) file=arg;
    else throw Error('Unexpected argument: '+arg);
  }
  if(!file) {usage();process.exitCode=2;return;}
  const doc=read(file), report=api.inspect(doc,settings,source?read(source):null);
  if(mode==='--json') console.log(JSON.stringify(report,null,2));
  else if(mode==='--csv') process.stdout.write(api.csv(doc,report));
  else {
    for(const item of report.results) if(item.flags.length)
      console.log('#'+(item.index+1),api.stamp(doc.cues[item.index].start,'.'),item.flags.join(', '));
    console.log(report.flagged+' / '+doc.cues.length+' cues flagged. '+report.missing+' source cues missing by count.');
  }
  if(report.flagged || report.missing) process.exitCode=1;
}
try {run();} catch(e) {console.error(e.message);process.exitCode=2;}
