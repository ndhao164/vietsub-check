/* VietSub Check. The browser and CLI run the same checks without a network request. */
(function (scope, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.VietSub = api;
})(globalThis, function () {
  'use strict';
  const defaults = Object.freeze({ maxCps: 17, maxChars: 42, maxLines: 2, minMs: 800, scanHan: true });
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('vi', { granularity: 'grapheme' }) : null;
  const maxSize = 5 * 1024 * 1024;
  const maxCues = 20000;

  function fail(code, line) {
    const err = new Error(code + (line ? ' @ ' + line : ''));
    err.code = code;
    err.line = line;
    throw err;
  }

  function decode(bytes) {
    if (bytes.length > maxSize) fail('size');
    const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { fail('encoding'); }
  }

  function toMs(value) {
    const match = String(value).trim().match(/^(?:(\d{1,6}):)?([0-5]\d):([0-5]\d)[,.](\d{1,3})$/);
    if (!match) return null;
    const [, h, m, s, sub] = match;
    return ((Number(h || 0) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(sub.padEnd(3, '0'));
  }

  function stamp(ms, separator = ',') {
    if (!Number.isSafeInteger(ms) || ms < 0) fail('timestamp');
    const p = n => String(n).padStart(2,'0');
    return p(Math.floor(ms/3600000)) + ':' + p(Math.floor(ms/60000)%60) + ':' +
      p(Math.floor(ms/1000)%60) + separator + String(ms%1000).padStart(3,'0');
  }

  // Preserve raw blocks, IDs, cue settings, styles and comments on round-trip.
  // Reject unparseable blocks rather than silently omitting any dialogue.
  function parse(input) {
    if (typeof input !== 'string' || !input.trim()) fail('empty');
    if (input.length > maxSize || new TextEncoder().encode(input).length > maxSize) fail('size');
    if (input.includes('\0')) fail('encoding');
    const lines = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const parts = [], cues = [];
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    const format = /^WEBVTT(?:[ \t]|$)/.test(lines[i]) ? 'vtt' : 'srt';
    while (i < lines.length) {
      if (!lines[i].trim()) { i++; continue; }
      const first = i;
      while (i < lines.length && lines[i].trim()) i++;
      const block = lines.slice(first, i);
      if (format === 'vtt' && (parts.length === 0 || /^(?:NOTE(?:[ \t]|$)|STYLE$|REGION$)/.test(block[0]))) {
        if (block.some(line => line.includes('-->'))) fail('separator', first + 1);
        parts.push({ raw: block.join('\n') });
        continue;
      }
      const pos = block[0].includes('-->') ? 0 : 1;
      const match = block[pos]?.trim().match(/^(\S+)\s*-->\s*(\S+)([ \t]+.*)?$/);
      if (!match) fail('timestamp', first + 1 + Math.min(pos, block.length - 1));
      const start = toMs(match[1]), end = toMs(match[2]);
      if (start === null || end === null) fail('timestamp', first + pos + 1);
      const content = block.slice(pos + 1);
      if (content.reduce((sum,line)=>sum+line.length+1,0)>16385) fail('long',first+pos+2);
      const extra = content.findIndex(line => /^\s*(?:\d+:)?\d{1,2}:\d{1,2}[.,]\d+\s*-->/.test(line));
      if (extra >= 0) fail('separator', first + pos + 2 + extra);
      if (cues.length >= maxCues) fail('count');
      parts.push({ index: cues.length });
      cues.push({ id: pos ? block[0] : '', start, end, settings: match[3] || '',
        text: content.join('\n'), line: first + pos + 1 });
    }
    if (!cues.length) fail('empty');
    return { format, parts, cues };
  }

  function serialize(doc) {
    const sep = doc.format === 'vtt' ? '.' : ',';
    return doc.parts.map(part => {
      if (part.raw !== undefined) return part.raw;
      const cue = doc.cues[part.index];
      const id = cue.id || (doc.format === 'srt' ? String(part.index + 1) : '');
      if (/\n[ \t]*\n/.test(cue.text.trim())) fail('separator', cue.line);
      return (id ? id + '\n' : '') + stamp(cue.start, sep) + ' --> ' + stamp(cue.end, sep)
        + cue.settings + (cue.text.length ? '\n' + cue.text : '');
    }).join('\n\n') + '\n';
  }

  function visible(text) {
    // This removes common subtitle markup for counting only. Never inject subtitle HTML.
    return text.replace(/<\/?(?:i|b|u|font|ruby|rt|c|v|lang)(?=[\s.>])[^>]*>/gi, '')
      .replace(/<(?:(?:\d+):)?\d{2}:\d{2}\.\d{3}>/g, '')
      .replace(/\{\\[^}]*\}/g, '').replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, x =>
        ({'&amp;':'&','&lt;':'<','&gt;':'>','&nbsp;':' ','&lrm;':'','&rlm;':''})[x])
      .normalize('NFC');
  }
  function length(text) {
    if (!segmenter) return Array.from(text.normalize('NFC')).length;
    let n=0;
    for (const _ of segmenter.segment(text)) n++;
    return n;
  }
  function metrics(text) {
    const lines = visible(text).split('\n').map(s=>s.trim());
    const sizes = lines.map(length);
    return { chars: sizes.reduce((n,v)=>n+v,0), longest: sizes.reduce((n,v)=>Math.max(n,v),0),
      lines: lines.length, hasHan: /\p{Script=Han}/u.test(lines.join('')) };
  }

  function inspect(doc, options = {}, source = null) {
    const config = { ...defaults, ...options };
    const flags = doc.cues.map(()=>[]);
    const note = (i,code) => { if (!flags[i].includes(code)) flags[i].push(code); };
    // Sorting by start + furthest end also finds overlaps inside a long parent cue.
    const ordered = doc.cues.map((c,i)=>({start:c.start,end:c.end,i})).sort((a,b)=>a.start-b.start||a.i-b.i);
    let active = null;
    for (const c of ordered) {
      if (c.end<=c.start) { note(c.i,'duration'); continue; }
      if (active && c.start<active.end) { note(c.i,'overlap'); note(active.i,'overlap'); }
      if (!active || c.end>active.end) active=c;
    }
    const results = doc.cues.map((cue,i)=>{
      const ms = cue.end-cue.start;
      const measurement = metrics(cue.text);
      const cps = ms>0 ? measurement.chars*1000/ms : null;
      if (i>0 && cue.start < doc.cues[i-1].start) note(i,'order');
      if (!measurement.chars) note(i,'blank');
      if (cps!==null && cps>config.maxCps) note(i,'fast');
      if (ms>0 && ms<config.minMs) note(i,'short');
      if (measurement.longest>config.maxChars) note(i,'wide');
      if (measurement.lines>config.maxLines) note(i,'lines');
      if (measurement.hasHan && config.scanHan) note(i,'han');
      if (source) {
        const match = source.cues[i];
        if (!match) note(i,'extra');
        else if (match.start!==cue.start || match.end!==cue.end) note(i,'timing');
      }
      return { index:i, ms, cps, ...measurement, flags:flags[i] };
    });
    return {results, flagged:results.filter(r=>r.flags.length).length,
      missing:source ? Math.max(0,source.cues.length-doc.cues.length) : 0,
      maxEnd:ordered.reduce((n,c)=>Math.max(n,c.end),0)};
  }

  // Try one word boundary near the middle. Never rewrite tags, names or timing.
  function wrap(text, max) {
    if (/[<>{}]/.test(text) || text.length>4096) return null;
    const tidy = text.trim().replace(/\s+/g,' ');
    if (length(tidy)<=max) return tidy;
    const words=tidy.split(' '), sizes=words.map(length);
    let left=-1, right=sizes.reduce((n,v)=>n+v,0)+words.length-1;
    let best=null, score=Infinity;
    for (let i=1;i<words.length;i++) {
      left+=sizes[i-1]+1; right-=sizes[i-1]+1;
      const cost=Math.abs(left-right) - (/[.!?,…]$/.test(words[i-1]) ? 4 : 0);
      if (left<=max && right<=max && cost<score) { score=cost;best=i; }
    }
    return best===null ? null : words.slice(0,best).join(' ')+'\n'+words.slice(best).join(' ');
  }

  function csv(doc, report) {
    // Only generated measurements and constant codes. No user text or formulas.
    const fields = ['cue','start','end','duration_ms','characters','max_line','lines','cps','checks'];
    const rows=report.results.map((r,i)=>[i+1,stamp(doc.cues[i].start,'.'),stamp(doc.cues[i].end,'.'),
      r.ms,r.chars,r.longest,r.lines,r.cps===null?'':r.cps.toFixed(2),r.flags.join('|')].join(','));
    for(let j=1;j<=report.missing;j++) rows.push([doc.cues.length+j,'','','','','','','','missing'].join(','));
    return [fields.join(','),...rows].join('\r\n')+'\r\n';
  }
  return {defaults,maxSize,maxCues,decode,toMs,stamp,parse,serialize,visible,length,metrics,inspect,wrap,csv};
});
