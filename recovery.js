// Explicit, local project recovery. No File objects, samples or browser storage.
'use strict'
const recoveryEntries=[]
const recoverySchema='seis3d.recovery.v1'
const recoveryLabels=['File bytes','Records × samples','Encoding','Start / step (ms)','Measurement','Trace XY codes',
 'Grid bytes','Inline range','Crossline range','2D line / position / step','Shot line byte','Header checks']
function recoveryContext(){
 const m=lineMapping(),codes=new Set()
 for(let j=0;j<D.count;j++)codes.add(raw(j,89,2))
 const range=a=>a.length?a[0]+' … '+a.at(-1)+' ('+a.length+')':'—'
 const units=new DataView(D.bin).getUint16(54,D.little)
 return [
  String(recordSources.get(D).size),D.count+' × '+D.n,
  'Rev '+D.rev+' · '+D.fmt+' · '+(D.little?'LE':'BE'),
  timingIssue?'Mixed':originTime+' / '+(D.dt||'unset'),
  ['Unset','Metres','Feet'][units]||'Code '+units,
  [...codes].sort((a,b)=>a-b).join(', ').slice(0,120),
  fields[20][1]+' / '+fields[21][1],range(Y),range(X),
  m?[m.line??'—',m.position,m.step].join(' / '):'—',String(shotLineByte()||'—'),headerMode(D)
 ]
}
async function recoveryHash(data){
 if(!globalThis.crypto?.subtle)throw Error('Use localhost or HTTPS to verify files.')
 const bytes=typeof data==='string'?new TextEncoder().encode(data):data
 const digest=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
}
// Hash each block once, then hash the ordered digest list with its length.
// Block boundaries follow whole records so we can also compare original headers.
async function recoverySource(d,active,progress){
 const file=recordSources.get(d),journal=headerJournals.get(d),parts=[]
 const chunk=Math.max(1,Math.floor(4194304/d.stride))
 const changes=[]
 for(let first=0;first<d.count;first+=chunk){
  const end=Math.min(first+chunk,d.count)
  const start=first?d.start+first*d.stride:0,stop=d.start+end*d.stride
  const block=new Uint8Array(await file.slice(start,stop).arrayBuffer())
  if(!active())return
  if(block.length!==stop-start)throw Error('Short read. Reopen the original SEG-Y.')
  parts.push(await recoveryHash(block))
  if(!active())return
  for(let j=first;j<end;j++){
   const original=journal?.get(j),at=d.start+j*d.stride-start
   for(let k=0;k<240;k++){
    const before=block[at+k],now=d.headers[j*240+k]
    if((original?original[k]:now)!==before)throw Error('Original header mismatch on trace '+(j+1)+'. Reopen the original SEG-Y.')
    if(before===now)continue
    if(changes.length>=100000)throw Error('Over 100,000 edited bytes. Use Save edited copy instead.')
    changes.push([j+1,k+1,before,now])
   }
  }
  progress(end,d.count)
 }
 const source=await recoveryHash(JSON.stringify([file.size,d.stride,parts]))
 return {source,context:recoveryContext(),changes}
}
function recoveryValidate(entry){
 const {label,name,context,source,changes}=entry
 const validText=s=>typeof s==='string'&&s.trim()&&s.length<=512&&!/[\x00-\x1f\x7f]/.test(s)
 if(!validText(label)||!validText(name)||typeof source!=='string'||!/^[a-f0-9]{64}$/.test(source)||
    !Array.isArray(context)||context.length!==recoveryLabels.length||!context.every(validText)||
    !Array.isArray(changes)||changes.length>100000)throw Error('Invalid checkpoint metadata or size.')
 let last=-1
 for(const row of changes){
  if(!Array.isArray(row)||row.length!==4||!row.every(Number.isInteger))throw Error('Invalid edit row.')
  const [trace,byte,from,to]=row,index=(trace-1)*240+byte-1
  if(trace<1||trace>100000||byte<1||byte>240||index<=last||from<0||from>255||to<0||to>255||from===to)
   throw Error('Invalid or repeated trace byte.')
  last=index
 }
 return {label,name,context,source,changes}
}
function recoveryConflict(entry,input){
 if(!input)return 'Open the original SEG-Y to compare.'
 if(entry.source!==input.source)return 'Source mismatch · File contents differ. Open the matching original.'
 const mismatch=entry.context.findIndex((v,i)=>v!==input.context[i])
 if(mismatch!==-1)return 'Settings differ · Check '+recoveryLabels[mismatch]+'.'
 if(input.changes.length&&input.changes.length===entry.changes.length&&
    input.changes.every((row,i)=>row.every((v,j)=>v===entry.changes[i][j])))
  return 'Session matches checkpoint · Save recovery before leaving this tab.'
 if(input.changes.length)return 'Session edits present · Save a checkpoint or copy, then reopen the original before restoring.'
 if(!entry.changes.length)return 'Source verified · No edits in this checkpoint.'
 const locks=headerLocks()
 for(const [trace,byte,from] of entry.changes){
  if(trace>D.count||D.headers[(trace-1)*240+byte-1]!==from)return 'Original value differs · Trace '+trace+', byte '+byte+'.'
  if(locks.some(([a,b])=>a<=byte&&byte<=b))return 'Protected byte '+byte+' · Restore blocked.'
 }
 return ''
}
function restoreHeaderBytes(changes){
 const originals=new Map()
 for(const [trace] of changes){
  const j=trace-1
  if(!originals.has(j))originals.set(j,D.headers.slice(j*240,j*240+240))
 }
 for(const [trace,byte,,value] of changes)D.headers[(trace-1)*240+byte-1]=value
 headerJournals.set(D,originals)
 undo.push({recovery:changes});if(undo.length>8)undo.shift()
 surveyLocations.delete(D)
}
function undoRecovery(changes){
 const locks=headerLocks()
 for(const [trace,byte,,value] of changes){
  if(locks.some(([a,b])=>byte>=a&&byte<=b)||D.headers[(trace-1)*240+byte-1]!==value)
   return warn('Restore the earlier mapping and byte values before undoing recovery.')
 }
 undo.pop()
 for(const [trace,byte,from] of changes)D.headers[(trace-1)*240+byte-1]=from
 for(const [trace] of changes)trackHeader(trace-1)
 surveyLocations.delete(D)
 closeLab();switchTab(3)
}
function recoveryPanel(){
 const d=D,reason=recordLimit(d)
 panel('Project recovery',`<div id=recDesk>
 <div class=row><b>Current survey</b><strong id=recName></strong><span id=recSource></span>
 <button id=recLoad class=push>Open recovery…</button><input id=recFile type=file accept=".json" hidden>
 <button id=recSave class=primary>Save recovery</button></div>
 <div class=row><label>Checkpoint <input id=recLabel maxlength=60 placeholder="Survey and edit stage"></label>
 <button id=recAdd disabled>Capture current</button><span id=recProgress role=status></span></div>
 <div id=recStatus role=status></div>
 <div id=recGrid>
 <section><div class=row><b>Project checkpoints</b><span id=recCount></span><button id=recRemove class=push>Remove</button></div>
 <div class=recScroll><table><thead><tr><th>Checkpoint / source</th><th>Bytes Δ</th><th>Original</th></tr></thead><tbody id=recEntries></tbody></table></div>
 <div class=row><b>Source identity</b><span>· block SHA-256</span></div><code id=recHash></code></section>
 <section><div class=row><b>Survey comparison</b><span id=recDiff class=push></span></div>
 <div class=recScroll><table><thead><tr><th>Property</th><th>Saved</th><th>Current</th></tr></thead><tbody id=recMeta></tbody></table></div></section>
 <section><div class=row><b>Changed bytes</b><span class=push>Hex · file order</span></div>
 <div class=recScroll><table><thead><tr><th>Trace</th><th>Byte</th><th>Original</th><th>Current</th><th>Saved</th></tr></thead><tbody id=recBytes></tbody></table></div>
 <div class=row><span id=recPage></span><button id=recPrev class=push>Previous</button><button id=recNext>Next</button></div></section>
 </div>
 <div class=row><label><input id=recAgree type=checkbox disabled>I reviewed all changes for this survey</label>
 <button id=recEditor class=push>Header editor</button><button id=recRestore class=primary disabled>Restore edits</button></div>
 <small>Capture includes all applied header changes, even outside filters. Save before reloading. Only open trusted recovery files. Keep source names, changed bytes and survey details private.</small>
 <details><summary>Scope and limits</summary><p>Open the complete original for each checkpoint. Compare the source fingerprint, grid, units and timing. File names may change. Checkpoints contain no survey samples, processing, interpretation or pending input. Restoring changes memory only. Use Undo edit or Save edited copy in the header editor. Opening a recovery file adds its checkpoints to this tab. Remove clears only the selected checkpoint from this tab.</p>
 <p>Original-format copy limits apply. Maximum 16 checkpoints, 100,000 changed bytes each and 8 MiB per recovery file. Checksums detect changes but do not authenticate an author.</p></details>
 </div>`)
 const el=id=>$('rec'+id),desk=el('Desk'),entries=recoveryEntries
 const active=()=>d===D&&desk.isConnected&&lab.open
 let input=null,selected=0,page=0,busy=false
 const entry=()=>entries[selected]
 const status=el('Status')
 el('Name').textContent=d.name
 el('Label').value=d.name.slice(0,60)
 el('Editor').disabled=!!reason
 el('Editor').onclick=editPanel
 function cell(row,text){const node=row.insertCell();node.textContent=text;return node}
 function renderBytes(){
  const body=el('Bytes'),list=entry()?.changes||[]
  body.replaceChildren()
  const hex=v=>v==null?'—':v.toString(16).toUpperCase().padStart(2,'0')
  for(const [trace,byte,from,to] of list.slice(page,page+50)){
   const row=body.insertRow(),now=input&&trace<=d.count?d.headers[(trace-1)*240+byte-1]:null
   for(const v of [trace,byte,hex(from),hex(now),hex(to)])cell(row,v)
   if(now!=null&&now!==from&&now!==to)row.className='diff'
  }
  body.parentNode.parentNode.scrollTop=0
  el('Prev').disabled=!page
  el('Next').disabled=page+50>=list.length
  el('Page').textContent=list.length?(page+1)+'–'+Math.min(page+50,list.length)+' / '+list.length:'No changes'
 }
 function render(){
  const item=entry(),body=el('Entries')
  el('Count').textContent=entries.length+' / 16'
  el('Remove').disabled=!item||busy
  el('Save').disabled=!entries.length||busy
  el('Load').disabled=busy||entries.length>=16
  el('Add').disabled=busy||!input||entries.length>=16
  body.replaceChildren()
  entries.forEach((e,i)=>{
   const row=body.insertRow(),button=document.createElement('button'),td=row.insertCell()
   button.textContent=e.label;button.title=e.label
   button.setAttribute('aria-pressed',String(i===selected))
   td.append(button,document.createElement('br'),e.name)
   cell(row,e.changes.length)
   cell(row,input?(input.source===e.source?'Match':'Different'):'—')
   if(i===selected)row.className='chosen'
   row.onclick=()=>{selected=i;render()}
  })
  el('Hash').textContent=item?.source||input?.source||'—'
  const meta=el('Meta')
  meta.replaceChildren()
  let diff=0
  recoveryLabels.forEach((label,i)=>{
   const row=meta.insertRow(),saved=item?.context[i],now=input?.context[i]
   for(const s of [label,saved??'—',now??'—'])cell(row,s)
   if(saved&&now&&saved!==now){row.className='diff';diff++}
  })
  el('Diff').textContent=item&&input?diff+' different':''
  page=0;renderBytes()
  const conflict=item?recoveryConflict(item,input):'Capture the current survey or open a recovery file.'
  status.textContent=conflict||'Source and settings verified · '+item.changes.length+' changed bytes ready for review.'
  status.classList.toggle('blocked',!!item&&!!input&&!!conflict&&!conflict.startsWith('Session matches')&&!conflict.startsWith('Source verified'))
  el('Agree').checked=false;el('Agree').disabled=busy||!!conflict
  el('Restore').disabled=true
 }
 el('Prev').onclick=()=>{page-=50;renderBytes()}
 el('Next').onclick=()=>{page+=50;renderBytes()}
 el('Agree').onchange=()=>el('Restore').disabled=!el('Agree').checked
 el('Restore').onclick=()=>{
  const item=entry()
  if(!active()||busy||!item||!el('Agree').checked||recoveryConflict(item,input))return
  restoreHeaderBytes(item.changes)
  switchTab(3);editPanel()
  warn('Restored '+item.changes.length+' bytes. Undo edit reverses this checkpoint.')
 }
 el('Remove').onclick=()=>{
  entries.splice(selected,1);selected=Math.max(0,Math.min(selected,entries.length-1));render()
 }
 const limit=8*1024*1024
 const encode=list=>JSON.stringify({schema:recoverySchema,entries:list})
 function append(list){
  const additions=list.filter(x=>!entries.some(e=>e.checksum===x.checksum))
  if(!additions.length)throw Error('Checkpoint already in this project. Choose another label for a new stage.')
  if(entries.length+additions.length>16||new Blob([encode(entries.concat(additions))]).size>limit)
   throw Error('Project exceeds 16 checkpoints or 8 MiB. Save this project before removing any entries.')
  entries.push(...additions)
  selected=entries.length-1
 }
 async function task(work){
  if(busy)return
  busy=true;render()
  let message
  try{await work()}catch(e){message=e.message}
  finally{
   busy=false
   if(active()){
    render()
    if(message){status.textContent=message;status.classList.add('blocked')}
    else el('Entries').rows[selected]?.scrollIntoView({block:'nearest'})
   }
  }
 }
 el('Add').onclick=()=>task(async()=>{
  const e=recoveryValidate({label:el('Label').value.trim(),name:d.name,...input})
  const checksum=await recoveryHash(JSON.stringify(e))
  if(active())append([{...e,checksum}])
 })
 el('Save').onclick=()=>download(new Blob([encode(entries)],{type:'application/json'}),'Seis3D-recovery.json')
 el('Load').onclick=()=>el('File').click()
 el('File').onchange=()=>{
  const file=el('File').files[0]
  el('File').value=''
  if(!file)return
  task(async()=>{
   if(file.size>limit)throw Error('Recovery file exceeds 8 MiB.')
   let data
   try{data=JSON.parse(await file.text())}catch{throw Error('Cannot read recovery JSON.')}
   if(data?.schema!==recoverySchema||!Array.isArray(data.entries)||!data.entries.length||data.entries.length>16)
    throw Error('Expected Seis3D recovery v1. Project metadata reports cannot restore edits.')
   const verified=[]
   for(const item of data.entries){
    const e=recoveryValidate(item)
    const checksum=await recoveryHash(JSON.stringify(e))
    if(checksum!==item.checksum)throw Error('Checkpoint checksum mismatch. Nothing imported.')
    verified.push({...e,checksum})
   }
   if(active()){
    append(verified)
    const match=entries.findIndex(e=>e.source===input?.source)
    if(match>=0&&entry()?.source!==input?.source)selected=match
   }
  })
 }
 if(reason){el('Progress').textContent=reason;render();return}
 task(async()=>{
  el('Progress').textContent='Reading original…'
  try{
   input=await recoverySource(d,active,(done,total)=>el('Progress').textContent='Verifying '+done+' / '+total)
   if(!active())return
   const match=entries.findIndex(e=>e.source===input.source)
   if(match>=0)selected=match
   el('Source').textContent='· '+input.source.slice(0,12)
   el('Progress').textContent='Source read · '+input.changes.length+' edited bytes'
  }catch(e){el('Progress').textContent='Verification stopped';throw e}
 })
}
