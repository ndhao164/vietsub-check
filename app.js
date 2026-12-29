(() => {
  'use strict';
  const api=window.VietSub, tracks=window.exampleTracks;
  const $=id=>document.getElementById(id);
  const text=(id,value)=>{ $(id).textContent=value; };
  const pad=n=>String(n).padStart(2,'0');
  const local=(n,d=1)=>n.toLocaleString('vi-VN',{maximumFractionDigits:d,minimumFractionDigits:d});
  const compact=t=>api.stamp(t,'.').replace(/^00:/,'');
  const small=()=>window.matchMedia('(max-width:900px)').matches;
  const pageSize=()=>small()?6:10;
  const el=(tag,cls,content)=>{
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(content!==undefined)node.textContent=content;
    return node;
  };
  const ns='http://www.w3.org/2000/svg';
  function icon(id){
    const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
    svg.setAttribute('class','ico');svg.setAttribute('aria-hidden','true');
    use.setAttribute('href','#'+id);svg.append(use);return svg;
  }
  let doc,source,report,config={...api.defaults},active=0,showFlagged=false,page=0,sourceName='',
    filename='',sample=false,history=[],edited=0,exported=0,nextVersion=0,loadSerial=0;
  const old=()=>doc.cues[active];
  function typed(){
    const orig=old();
    return {...orig,start:api.toMs($('start').value),end:api.toMs($('end').value),text:$('dialogue').value};
  }
  function dirty(){
    if(!doc)return false;
    const draft=typed(),before=old();
    return draft.text!==before.text||draft.start!==before.start||draft.end!==before.end;
  }
  function loseChanges(all=false){
    if(!dirty() && !(all && edited!==exported))return true;
    return confirm(all?'Bạn chưa tải về các thay đổi. Bỏ thay đổi và mở tệp khác?':'Câu này chưa lưu. Bỏ thay đổi và tiếp tục?');
  }
  function notice(message,ok=false){
    $('notice').hidden=!message;
    $('notice').classList.toggle('good',ok);
    text('notice',message);
    if(message && $('notice').getBoundingClientRect().top<0) $('notice').scrollIntoView({block:'nearest'});
  }
  function errorMessage(e){
    const messages={
      empty:'Không tìm thấy câu phụ đề. Hãy mở một tệp SRT hoặc VTT có lời thoại.',
      encoding:'Không đọc được bảng mã. Hãy lưu tệp ở UTF-8 hoặc UTF-16 có dấu nhận dạng BOM.',
      size:'Tệp lớn hơn 5 MB. Hãy chia nhỏ phụ đề rồi mở lại.',
      count:'Mỗi lần có thể kiểm tra tối đa 20.000 câu.',
      timestamp:'Mốc thời gian không hợp lệ. Ví dụ hợp lệ là 00:00:01,000 --> 00:00:03,500.',
      separator:'Hãy ngăn cách các câu bằng một dòng trống và kiểm tra phần đầu tệp.',
      long:'Một câu dài quá 16.384 ký tự. Kiểm tra lại các dòng trống giữa những câu.'
    };
    return (e.line?'Dòng '+e.line+'. ':'')+(messages[e.code]||'Không đọc được tệp. Hãy kiểm tra định dạng và thử lại.');
  }
  const flagText={
    duration:'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
    overlap:'Thời gian hiển thị chồng lên câu khác.',
    order:'Câu này bắt đầu sớm hơn câu trước.',
    blank:'Câu chưa có lời thoại hiển thị.',
    fast:'Tốc độ đọc vượt ngưỡng.',
    short:'Câu xuất hiện quá ngắn.',
    wide:'Có dòng vượt giới hạn ký tự.',
    lines:'Có quá nhiều dòng trong một câu.',
    han:'Còn chữ Hán. Kiểm tra xem có cần giữ nguyên không.',
    timing:'Mốc thời gian khác với câu gốc.',
    extra:'Không có câu tương ứng trong bản gốc.'
  };
  function explain(key,measure){
    switch(key){
      case 'fast':return 'Cần đọc '+local(measure.cps)+' ký tự/giây, vượt ngưỡng '+local(config.maxCps,Number.isInteger(config.maxCps)?0:1)+'.';
      case 'wide':return 'Dòng dài nhất có '+measure.longest+' ký tự, vượt ngưỡng '+config.maxChars+'.';
      case 'short':return 'Thời lượng dưới '+local(config.minMs/1000,2)+' giây.';
      case 'lines':return 'Câu có '+measure.lines+' dòng, vượt ngưỡng '+config.maxLines+'.';
      default:return flagText[key];
    }
  }
  function check(){
    report=api.inspect(doc,config,source);
    text('total',doc.cues.length);text('count',report.flagged);
    text('filename',filename);$('filename').title=filename;
    $('sample-tag').hidden=!sample;
    $('poster').hidden=!sample;
    text('save-text','Tải '+doc.format.toUpperCase());
    text('source-label',source?'Bản gốc · '+sourceName:'Có tệp gốc để so mốc?');
    $('source-label').title=sourceName;
    text('compare',source?'Đổi bản gốc':'Chọn bản gốc');
    $('remove-source').hidden=!source;
    const mismatch=source && source.cues.length!==doc.cues.length;
    $('source-note').hidden=!mismatch;
    text('source-note',mismatch?'Bản gốc có '+source.cues.length+' câu, bản đang mở có '+doc.cues.length+
      ' câu. Hãy kiểm tra vị trí tách hoặc gộp vì hai tệp được ghép theo thứ tự.':'');
    $('undo').disabled=!history.length;
    $('download').title=edited===exported?'Tải bản hiện tại':'Có thay đổi chưa tải về';
  }
  function timeline(){
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 1000 28');svg.setAttribute('preserveAspectRatio','none');
    const rect=(x,y,w,h,kind)=>{
      const r=document.createElementNS(ns,'rect');
      for(const [k,v] of Object.entries({x,y,width:w,height:h,rx:1.5,class:kind})) r.setAttribute(k,String(v));
      svg.append(r);
    };
    const limit=Math.max(report.maxEnd,old().start,1000);
    const units=1000/limit;
    // For long tracks map to one bar per occupied bin instead of creating thousands of nodes.
    const bins=new Map();
    doc.cues.forEach((cue,i)=>{
      if(i===active)return;
      const x=Math.floor(cue.start*units),end=Math.ceil(cue.end*units),prior=bins.get(x);
      bins.set(x,{end:Math.max(end,prior?.end||0),flag:!!report.results[i].flags.length||prior?.flag});
    });
    for(const [x,b] of bins)rect(x,4,Math.max(.9,b.end-x-1),20,b.flag?'problem':'bar');
    const here=old().start*units;
    rect(here,4,Math.max(1,(old().end-old().start)*units),20,'chosen');
    rect(Math.min(997,here),0,3,28,'cursor');
    $('rail').replaceChildren(svg);
    $('ticks').replaceChildren(...[0,.25,.5,.75,1].map(t=>el('span','',compact(Math.round(t*limit)).split('.')[0])));
  }
  function filtered(){
    const query=$('search').value.normalize('NFC').toLocaleLowerCase('vi').trim();
    return report.results.filter(r=>(!showFlagged||r.flags.length)&&(!query||
      doc.cues[r.index].text.normalize('NFC').toLocaleLowerCase('vi').includes(query)||
      (source?.cues[r.index]?.text||'').normalize('NFC').toLocaleLowerCase('vi').includes(query)));
  }
  function renderRows(follow=false){
    const list=filtered(),size=pageSize();
    if(follow) {
      const n=list.findIndex(r=>r.index===active);
      if(n!==-1)page=Math.floor(n/size);
    }
    page=Math.max(0,Math.min(page,Math.ceil(list.length/size)-1));
    $('all').setAttribute('aria-pressed',String(!showFlagged));
    $('flagged').setAttribute('aria-pressed',String(showFlagged));
    const from=page*size,to=Math.min(from+size,list.length),batch=[];
    for(const v of list.slice(from,to)){
      const i=v.index,c=doc.cues[i],warn=v.flags.length>0;
      const b=el('button','cue'+(warn?' warn':''));
      b.type='button';b.setAttribute('aria-current',String(i===active));
      const words=api.visible(c.text).replace(/\s+/g,' ').trim()||'(Câu trống)';
      const issues=v.flags.map(k=>flagText[k]).join(' ')||'Đạt ngưỡng';
      b.title=issues;
      b.append(el('span','n',pad(i+1)),el('span','start',compact(c.start)),
        el('span','content',words.slice(0,230)),el('span','speed'+(v.flags.includes('fast')?' warn':''),
          v.cps===null?'–':local(v.cps)),icon(warn?'warning':'ok'),el('span','sr',issues));
      b.addEventListener('click',()=>select(i,true));batch.push(b);
    }
    if(!list.length) batch.push(el('p','empty',$('search').value?'Không tìm thấy câu phù hợp.':'Không có câu nào vượt ngưỡng đã chọn.'));
    $('rows').replaceChildren(...batch);
    $('page-back').parentElement.hidden=list.length<=size;
    text('range',(from+1)+'–'+to+' / '+list.length);
    $('page-back').disabled=page===0;$('page-next').disabled=to>=list.length;
    $('previous').disabled=active===0;$('next').disabled=active===doc.cues.length-1;
  }
  function validate(draft){
    if(draft.start===null||draft.end===null)return 'Nhập mốc theo dạng 00:00:01,500 hoặc 00:01.500.';
    if(draft.end<=draft.start)return flagText.duration;
    if(!draft.text.trim())return 'Nhập lời thoại trước khi lưu câu.';
    if(draft.text.length>16384)return 'Lời thoại quá dài. Giới hạn mỗi câu là 16.384 ký tự.';
    if(/\n[ \t]*\n/.test(draft.text.trim())||/(?:^|\n)\s*(?:\d+:)?\d{2}:\d{2}[.,]\d+\s*-->/.test(draft.text))
      return 'Mỗi ô chỉ chứa lời thoại của một câu. Xóa dòng trống hoặc mốc thời gian trong lời thoại.';
    return '';
  }
  function preview(){
    const d=typed();
    const changed=dirty(),problem=validate(d);
    $('apply').disabled=!changed||!!problem;$('discard').disabled=!changed;
    $('edit-error').hidden=!problem;text('edit-error',problem);
    const m=api.metrics(d.text),duration=(d.end-d.start)/1000;
    const valid=d.start!==null&&d.end!==null&&duration>0;
    text('preview',api.visible(d.text).slice(0,400));
    text('playhead',d.start===null?'—':api.stamp(d.start,'.'));
    text('duration',valid?local(duration,2)+' giây':'— giây');
    text('speed',valid?local(m.chars/duration)+' CPS':'— CPS');
    text('chars',m.chars+' ký tự');
    const ref=source?.cues[active];
    const actions=[];
    function quick(label,fn){
      const btn=el('button','link-button',label);btn.type='button';
      btn.addEventListener('click',()=>{fn();preview();$('dialogue').focus();});
      actions.push(btn);
    }
    if(ref && (ref.start!==d.start || ref.end!==d.end)) quick('Dùng mốc gốc',()=>{
      $('start').value=api.stamp(ref.start);$('end').value=api.stamp(ref.end);
    });
    const wrapped=m.longest>config.maxChars && config.maxLines>=2 ? api.wrap(d.text,config.maxChars):null;
    if(wrapped && wrapped!==d.text)quick('Chia lại dòng',()=>{$('dialogue').value=wrapped;});
    if(sample) {
      const solved=answer.cues[active];
      if(solved.text!==d.text)quick('Dùng lời đã sửa',()=>{$('dialogue').value=solved.text;});
    }
    $('quick').replaceChildren(...actions);
    // A draft only changes the inspector. Row counts and exports use saved values.
    let result=report.results[active];
    if(changed && valid){
      const flags=[];
      if(m.chars/duration>config.maxCps)flags.push('fast');
      if(d.end-d.start<config.minMs)flags.push('short');
      if(m.longest>config.maxChars)flags.push('wide');
      if(m.lines>config.maxLines)flags.push('lines');
      if(!m.chars)flags.push('blank');
      if(m.hasHan&&config.scanHan)flags.push('han');
      if(doc.cues.some((v,i)=>i!==active&&v.start<v.end&&v.start<d.end&&d.start<v.end))flags.push('overlap');
      if(active>0&&doc.cues[active-1].start>d.start)flags.push('order');
      if(ref && (ref.start!==d.start||ref.end!==d.end))flags.push('timing');
      if(source&&!ref)flags.push('extra');
      result={...m,cps:m.chars/duration,flags};
    }
    const messages=[];
    if(!problem && !result.flags.length) {
      const ok=el('p','good');ok.append(icon('ok'),changed?'Bản nháp đạt ngưỡng. Lưu câu để áp dụng.':'Đạt các ngưỡng đã chọn.');messages.push(ok);
    }else if(!problem)for(const key of result.flags){
      const item=el('p');item.append(icon('warning'),explain(key,result));messages.push(item);
    }
    $('checks').replaceChildren(...messages);
  }
  function editor(){
    const c=old(),sep=doc.format==='vtt'?'.':',';
    text('edit-label','Câu '+pad(active+1));
    $('start').value=api.stamp(c.start,sep);$('end').value=api.stamp(c.end,sep);$('dialogue').value=c.text;
    $('reference').hidden=!source?.cues[active];
    text('reference-text',source?.cues[active]?.text||'');
    preview();
  }
  function draw(){check();timeline();renderRows(true);editor();}
  function select(i,move){
    if(i<0||i>=doc.cues.length)return;
    if(i!==active){
      if(!loseChanges())return;
      active=i;timeline();renderRows(true);editor();
    }
    if(move){
      $('edit-label').focus({preventScroll:true});
      if(small()||$('editor').getBoundingClientRect().top<0)$('editor').scrollIntoView({block:'start'});
    }
  }
  function setDoc(parsed,name,example=false){
    doc=parsed;filename=name;sample=example;
    source=example?api.parse(tracks.original):null;sourceName=example?'Tiếng Trung · 9 câu':'';
    history=[];edited=exported=0;active=0;page=0;showFlagged=false;$('search').value='';
    notice('');check();
    active=report.results.findIndex(r=>r.flags.length);if(active<0)active=0;
    timeline();renderRows(true);editor();
  }
  const answer=api.parse(tracks.reviewed);
  function demo(reviewed){
    if(!loseChanges(true))return;
    loadSerial++;
    setDoc(api.parse(reviewed?tracks.reviewed:tracks.practice),reviewed?'Chuyến tàu cuối · đã sửa.srt':'Chuyến tàu cuối.srt',true);
    $('check').scrollIntoView({block:'start'});
  }
  async function loadFile(file,reference=false){
    if(!file)return;
    const seq=++loadSerial;
    try{
      if(file.size>api.maxSize)throw Object.assign(new Error('size'),{code:'size'});
      const data=await file.arrayBuffer();
      if(seq!==loadSerial)return;
      const parsed=api.parse(api.decode(new Uint8Array(data)));
      if(!loseChanges(!reference))return;
      if(reference){source=parsed;sourceName=file.name;notice('');draw();}
      else setDoc(parsed,file.name);
      $('check').scrollIntoView({block:'start'});
    }catch(e){if(seq===loadSerial)notice(errorMessage(e));}
  }
  for(const [button,input] of [['open-btn','subs'],['compare','source']]){
    $(button).addEventListener('click',()=>$(input).click());
    $(input).addEventListener('change',event=>{
      const file=event.target.files[0];event.target.value='';loadFile(file,input==='source');
    });
  }
  $('remove-source').onclick=()=>{if(loseChanges()){loadSerial++;source=null;sourceName='';draw();}};
  $('practice').onclick=()=>demo(false);$('reviewed').onclick=()=>demo(true);
  $('all').onclick=()=>{showFlagged=false;page=0;renderRows(true);};
  $('flagged').onclick=()=>{showFlagged=true;page=0;renderRows();};
  $('search').oninput=()=>{page=0;renderRows();};
  $('page-back').onclick=()=>{page--;renderRows();};
  $('page-next').onclick=()=>{page++;renderRows();};
  $('previous').onclick=()=>select(active-1,false);$('next').onclick=()=>select(active+1,false);
  for(const name of ['start','end','dialogue'])$(name).oninput=preview;
  $('discard').onclick=editor;
  $('apply').onclick=()=>{
    const d=typed();if(validate(d)||!dirty())return;
    history.push({index:active,cue:old(),version:edited});if(history.length>100)history.shift();
    d.text=d.text.replace(/^\s*\n|\n\s*$/g,'');doc.cues[active]=d;edited=++nextVersion;
    notice('');draw();
  };
  $('undo').onclick=()=>{
    if(!history.length||!loseChanges())return;
    const last=history.pop();active=last.index;doc.cues[active]=last.cue;edited=last.version;
    showFlagged=false;$('search').value='';notice('');draw();
  };
  function download(csv){
    if(dirty()){text('edit-error','Hãy lưu câu hoặc đặt lại trước khi tải tệp.');$('edit-error').hidden=false;$('editor').scrollIntoView({block:'nearest'});return;}
    if(!csv && report.results.some(r=>r.flags.includes('blank')||r.flags.includes('duration'))){
      notice('Hãy sửa câu trống và khoảng thời gian không hợp lệ trước khi tải phụ đề. Bạn vẫn có thể xuất CSV.');
      select(report.results.findIndex(r=>r.flags.includes('blank')||r.flags.includes('duration')),true);
      return;
    }
    try{
      const value=csv?'\uFEFF'+api.csv(doc,report):api.serialize(doc);
      if(!csv){
        const trial=api.parse(value);
        if(trial.cues.length!==doc.cues.length)throw Error('roundtrip');
      }
      const mime=csv?'text/csv':doc.format==='vtt'?'text/vtt':'application/x-subrip';
      const link=el('a');const blob=new Blob([value],{type:mime+';charset=utf-8'});
      link.href=URL.createObjectURL(blob);
      link.download=filename.replace(/\.(srt|vtt)$/i,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').slice(0,150)
        +(csv?'-kiem-tra.csv':'-da-soat.'+doc.format);
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      if(!csv)exported=edited;
      notice('Đã tạo '+link.download+'.',true);
    }catch(e){notice(errorMessage(e));}
  }
  $('download').onclick=()=>download(false);$('csv').onclick=()=>download(true);
  $('paste-btn').onclick=()=>{$('paste-error').hidden=true;$('paste-modal').showModal();$('pasted').focus();};
  $('load-text').onclick=()=>{
    try{
      const parsed=api.parse($('pasted').value);if(!loseChanges(true))return;
      loadSerial++;setDoc(parsed,'phu-de.'+parsed.format);$('paste-modal').close();$('pasted').value='';
    }catch(e){text('paste-error',errorMessage(e));$('paste-error').hidden=false;}
  };
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  function fillLimits(cfg){
    const fields=$('settings').elements;
    for(const n of ['maxCps','maxChars','maxLines'])fields[n].value=cfg[n];
    fields.minSec.value=cfg.minMs/1000;fields.scanHan.checked=cfg.scanHan;
  }
  $('thresholds').onclick=()=>{fillLimits(config);$('limit-modal').showModal();};
  $('defaults').onclick=()=>fillLimits(api.defaults);
  $('settings').onsubmit=event=>{
    event.preventDefault();
    const fields=$('settings').elements;
    config={maxCps:+fields.maxCps.value,maxChars:+fields.maxChars.value,maxLines:+fields.maxLines.value,
      minMs:Math.round(fields.minSec.value*1000),scanHan:fields.scanHan.checked};
    $('limit-modal').close();check();timeline();renderRows(true);preview();
  };
  const dragging=e=>e.dataTransfer?.types.includes('Files');
  document.addEventListener('dragover',e=>{if(dragging(e)){e.preventDefault();$('drop').hidden=false;}});
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true;});
  document.addEventListener('drop',e=>{
    if(!dragging(e))return;
    e.preventDefault();$('drop').hidden=true;
    if(document.querySelector('dialog[open]'))return;
    if(e.dataTransfer.files.length!==1){notice('Mỗi lần chỉ thả một tệp. Sau đó bạn có thể chọn thêm bản gốc.');return;}
    loadFile(e.dataTransfer.files[0]);
  });
  window.addEventListener('beforeunload',e=>{if(dirty()||edited!==exported){e.preventDefault();e.returnValue='';}});
  window.matchMedia('(max-width:900px)').addEventListener('change',()=>renderRows(true));
  setDoc(api.parse(tracks.practice),'Chuyến tàu cuối.srt',true);
})();
