// Seis3D • proprietary survey inspection and interpretation tools
'use strict'
fields.push(['Active horizon'])
let horizons=[],active=0,pencil=false,historyOps=[],snap=0,snapGate=4
let reference=null,comparison='a',mixFactor=.5,depthVelocity=0,wiggleSpace=10,wiggleGain=1,exportScale=0
let fileIndex=null,scanJob=null,compareJob=null
const colorSet=['#29ffba','#ffcb42','#ff6491','#69bdff','#a484ff','#ffa572']
const numberText=x=>Number.isFinite(x)?Number(x.toPrecision(6)).toString():'—'
const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const cards=rows=>'<div class=numbers>'+rows.map(([k,v])=>'<div><small>'+escapeText(k)+'</small><em>'+escapeText(v)+'</em></div>').join('')+'</div>'
function validMap(m){
 return Array.isArray(m)&&m.length===2&&m.every(k=>Number.isInteger(k)&&k>=1&&k<=237)&&Math.abs(m[0]-m[1])>=4
}
function validateMetadata(d){
 if(d.format&&!['ZGY','RSF','Parquet'].includes(d.format))throw Error('Invalid survey format')
 if(d.depthStep!=null&&(!Number.isFinite(d.depthStep)||!Number.isFinite(d.depthOrigin)))throw Error('Invalid depth axis')
 if(d.startMs!=null&&!Number.isFinite(d.startMs))throw Error('Invalid time origin')
 if(d.bins&&(!Array.isArray(d.bins)||d.bins.length!==d.count||!d.bins.every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isSafeInteger))))throw Error('Invalid bin coordinates')
 if(d.mapping&&!validMap(d.mapping))throw Error('Invalid inline / crossline byte locations')
 if(d.cropAxis&&(!d.shape||d.shape.length!=3||!['x','y'].every((k,i)=>Array.isArray(d.cropAxis[k])&&d.cropAxis[k].length===d.shape[1-i]&&d.cropAxis[k].every(Number.isFinite))))throw Error('Invalid crop axes')
 if(d.region!=null&&typeof d.region!='string')throw Error('Invalid region')
}
function initInterpret(d,remap){
 ruler=null
 const [y,x]=validMap(d.mapping)?d.mapping:[189,193]
 fields[20][1]=y;fields[21][1]=x
 if(remap){fold=null;detachReference(false);overlayData=null;summary();pathIds=[];return}
 if(!d.region||d!==fileIndex?.current)fileIndex=null
 scanJob?.terminate();compareJob?.terminate()
 reference=null;comparison='a';depthVelocity=0;active=0;historyOps=[];pencil=false
 horizons=[{name:'Horizon 1',color:colorSet[0],visible:true,values:[]}]
}
// Count a group only when its secondary word varies. Zero IDs are ambiguous.
// Retain one example ID per group type, not a second copy of the trace index.
function gatherEvidence(key,secondary){
 const first=new Map()
 let count=0,example=null
 for(let j=0;j<D.count;j++){
  const id=val(j,key),v=val(j,secondary)
  if(!id||secondary===2&&v<=0)continue
  const group=key===1&&shotLineByte()?traceShotKey(j):id
  if(!first.has(group)){first.set(group,v);continue}
  const previous=first.get(group)
  if(previous!==null&&previous!==v){
   first.set(group,null)
   count++
   example??=id
  }
 }
 return {count,example}
}
// Original file handles remain session-only. A cached gather retains source IDs.
const gatherOrigins=new WeakMap()
function gatherOrigin(){
 if(gatherOrigins.has(D))return gatherOrigins.get(D)
 if(!isWindow()||!D.source||D.variable||D.shape||D.source.size!==D.start+D.stride*D.total)return null
 const {source,total,offset,options,fixed,mapping,gridConfirmed,gatherOnly}=D
 return {source,total,offset,fixed,options:{...options,mapping,mode:gridConfirmed?2:gatherOnly?1:0}}
}
// Shared by loaded-header inspection and the fixed-record scan worker.
// Header offsets here are zero based. Exclusions are mutually exclusive.
function receiverXY(view,p,little,qc){
 qc.checked++
 const x=view.getInt32(p+80,little),y=view.getInt32(p+84,little)
 if(!x&&!y){qc.zero++;return null}
 if(view.getInt16(p+88,little)!==1){qc.units++;return null}
 const s=view.getInt16(p+70,little)
 return s<0?[x/-s,y/-s]:[x*(s||1),y*(s||1)]
}
function receiverLineOK(p){
 return [[36,40],[70,72],[80,90]].every(([a,b])=>p+4<=a||p>=b)
}
function receiverSummary(q){
 return q.checked+' checked / '+q.zero+' zero pairs / '+q.units+' non-linear or unknown units'
}
function gatherQuery(){
 const cdp=num('gatherKey')===1,word=cdp?20:8,id=num('gatherId')
 const signed=v=>Number.isInteger(v)&&v>=-2147483648&&v<=2147483647
 const receiver=num('gatherKey')===2?[num('receiverX'),num('receiverY')]:null
 if(receiver&&(!receiver.every(Number.isFinite)||!$('receiverX').value||!$('receiverY').value||!receiver.some(Boolean)))
  throw Error('Enter both scaled receiver coordinates. The zero pair is excluded.')
 if(!receiver&&(!signed(id)||!id))throw Error('Enter a nonzero signed 32-bit header ID.')
 const byte=$('lineWord'),value=$('lineValue')
 let line=null
 if(byte.value!==''||value.value!==''||!byte.validity.valid||!value.validity.valid){
  const start=num('lineWord'),number=num('lineValue')
  if(!byte.validity.valid||!Number.isInteger(start)||start<1||start>237||(receiver?!receiverLineOK(start-1):Math.abs(start-1-word)<4))
   throw Error(receiver?'Choose a line byte outside the offset, receiver XY, scalar and unit words.':'Choose a line byte from 1 through 237 outside the gather ID word.')
  if(!value.value||!value.validity.valid||!signed(number))
   throw Error('Enter a signed 32-bit line ID. Clear both line fields to include every line.')
  line={word:start-1,id:number}
 }
 return receiver?{receiver,line}:{word,id,line}
}
// 2D header labels are independent of the volume grid and shot grouping.
function lineMapping(d=D){
 const m=d.options?.line2D
 if(!m||d.demo||d.shape)return null
 if(!validMap([m.line,m.position])&&!(m.line===null&&Number.isInteger(m.position)&&m.position>=1&&m.position<=237))return null
 if(!Number.isInteger(m.step)||m.step<1||m.step>4294967295)return null
 return {line:m.line,position:m.position,step:m.step}
}
function lineStats(m){
 const lines=new Map()
 for(let j=0;j<D.count;j++){
  const id=m.line?raw(j,m.line):null,p=raw(j,m.position)
  let row=lines.get(id)
  if(!row){
   row={id,traces:0,zero:0,repeats:0,gaps:0,irregular:0,first:p,last:p,positions:new Set()}
   lines.set(id,row)
  }
  row.traces++
  row.last=p
  if(!p)row.zero++
  else if(row.positions.has(p))row.repeats++
  else row.positions.add(p)
 }
 const sample=[]
 const summary={...m,lines:lines.size,traces:D.count,zero:0,repeats:0,gaps:0,irregular:0}
 for(const row of lines.values()){
  const values=[...row.positions].sort((a,b)=>a-b)
  delete row.positions
  for(let i=1;i<values.length;i++){
   const delta=values[i]-values[i-1]
   if(delta%m.step)row.irregular++
   else row.gaps+=delta/m.step-1
  }
  if(sample.length<50)sample.push(row)
  for(const k of ['zero','repeats','gaps','irregular'])summary[k]+=row[k]
 }
 return {lines,summary,sample}
}
// Keep navigation local until the reviewer explicitly opens a trace.
function lineNavigator(start){
 const m=lineMapping()
 if(!m||!pool.length)return warn('Map a 2D line and select traces first.')
 const line=j=>m.line?raw(j,m.line):null,pos=j=>raw(j,m.position)
 const groups=new Map()
 for(const j of pool){
  const key=line(j)
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(j)
 }
 const keys=[...groups.keys()].sort((a,b)=>a-b)
 let key=start===undefined?line(pool.includes(trace)?trace:pool[0]):start
 if(!groups.has(key))return warn('Line absent from this selection. Check filters.')
 panel('Linked 2D line',`<div id=lineNav>
  <div class=row><button id=prevLine aria-label="Previous line">‹</button>
  ${input('navLine','Line',key??1,1)}
  <button id=nextLine aria-label="Next line">›</button>
  ${input('navPosition','CDP / position',0,1)}<button id=findPosition>Find / next</button>
  <button class=primary id=openRecord>Open trace</button></div>

  <div class=linePanes><div><h3 id=sectionRange></h3>
  <canvas id=lineSection width=900 height=480 aria-label="Section in source order"></canvas></div>
  <div><h3 id=mapTitle></h3><canvas id=lineMap width=480 height=256 aria-label="Selected line locations"></canvas>
  <h3>Waveform · sample index →</h3><canvas id=lineWave width=480 height=192 aria-label="Trace waveform"></canvas></div></div>
  <p id=lineCursor role=status></p>
  <div class=row><label>Record <input id=lineRecord type=range min=1></label>
  <label>Sample <input id=lineSample type=range min=0></label></div>
  <small id=lineScope></small><p><small>Click a pane to inspect. Use the sliders for precise steps. Find again cycles repeated positions. Close keeps your previous view.</small></p>
 </div>`)
 const section=$('lineSection'),map=$('lineMap'),wave=$('lineWave')
 let ids,i,z=Z,first,size,image,locations,base,positions,xy
 const point=(canvas,e)=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
 function buildMap(){
  const unit=raw(ids[0],89,2)
  xy=unit===1&&ids.every(j=>raw(j,89,2)===1&&(val(j,11)||val(j,12)))
  $('mapTitle').textContent=xy?'Scaled source XY · Y up':'Position → / record ↓ · XY unavailable'
  let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity
  locations=ids.map((j,k)=>{
   const x=xy?val(j,11):pos(j),y=xy?val(j,12):-k
   left=Math.min(left,x);right=Math.max(right,x);low=Math.min(low,y);high=Math.max(high,y)
   return [x,y]
  })
  const sx=448/(right-left||1),sy=224/(high-low||1)
  const scale=Math.min(right===left?Infinity:sx,high===low?Infinity:sy,1e12)
  base=document.createElement('canvas');base.width=map.width;base.height=map.height
  const g=base.getContext('2d')
  g.fillStyle='#61c4d9'
  for(const p of locations){
   p[0]=240+(p[0]-(left+right)/2)*(xy?scale:sx)
   p[1]=128-(p[1]-(low+high)/2)*(xy?scale:sy)
   g.fillRect(p[0]-3,p[1]-3,6,6)
  }
 }
 function render(){
  warn('');$('openRecord').disabled=false
  const j=ids[i],p=pos(j),matches=positions.get(p)
  $('lineRecord').value=i+1;$('lineSample').value=z;$('navPosition').value=p
  const offset=Math.floor(i/size)*size,count=Math.min(size,ids.length-offset)
  if(first!==offset){
   first=offset
   image=raster(count,D.n,(x,y)=>amp(ids[first+x],y))
   $('sectionRange').textContent='Records '+(first+1)+'–'+(first+count)+' of '+ids.length+' · sample 0–'+(D.n-1)+' ↓'
  }
  const s=section.getContext('2d')
  s.clearRect(0,0,900,480);s.imageSmoothingEnabled=false;s.drawImage(image,0,0,900,480)
  for(const width of [4,2]){
   s.fillStyle=width===4?'#101924':'#ffaf49'
   s.fillRect((i-first+.5)*900/count-width/2,0,width,480)
   s.fillRect(0,(z+.5)*480/D.n-width/2,900,width)
  }
  const g=map.getContext('2d')
  g.clearRect(0,0,480,256);g.drawImage(base,0,0)
  g.strokeStyle='#ffaf49';g.lineWidth=4;g.beginPath();g.arc(...locations[i],9,0,2*Math.PI);g.stroke()
  const w=wave.getContext('2d')
  w.clearRect(0,0,480,192);w.fillStyle='#ffaf49';w.fillRect((z+.5)*480/D.n-1,0,2,192)
  w.strokeStyle='#52e2cc';w.lineWidth=1.7;w.beginPath()
  let connected=false
  for(let k=0;k<D.n;k++){
   const v=amp(j,k)
   if(!Number.isFinite(v)){connected=false;continue}
   w[connected?'lineTo':'moveTo']((k+.5)*480/D.n,96-90*Math.max(-1,Math.min(1,v/limit)))
   connected=true
  }
  w.stroke()
  const v=amp(j,z),time=D.dt||val(j,17)?' · '+ +(traceStart(j)+z*traceStep(j)).toFixed(6)+' ms':''
  $('lineCursor').textContent='Line '+(key??'single')+' · Position '+p+(p===0?' (possibly unset)':'')+
   (matches.length>1?' · Match '+(matches.indexOf(i)+1)+' of '+matches.length:'')+
   ' · Source trace '+sourceId(j)+' · Sample '+z+time+' · '+sampleQuantity()+' '+
   (Number.isFinite(v)?+v.toPrecision(7):'n/a')+(xy?' · Source XY '+val(j,11)+', '+val(j,12):'')
 }
 function load(id){
  key=id;ids=groups.get(key);ids.sort((a,b)=>sourceId(a)-sourceId(b))
  i=Math.max(0,ids.indexOf(trace));first=-1
  size=Math.min(256,Math.max(1,Math.floor(2000000/D.n)))
  positions=new Map()
  ids.forEach((j,k)=>{
   const p=pos(j)
   if(!positions.has(p))positions.set(p,[])
   positions.get(p).push(k)
  })
  const sorted=[...positions.keys()].filter(Boolean).sort((a,b)=>a-b)
  let gaps=0,irregular=0
  for(let k=1;k<sorted.length;k++){
   const d=sorted[k]-sorted[k-1]
   if(d%m.step)irregular++
   else gaps+=d/m.step-1
  }
  $('navLine').disabled=!m.line;$('navLine').value=key??1
  $('prevLine').disabled=key===keys[0];$('nextLine').disabled=key===keys.at(-1)
  $('lineRecord').max=ids.length;$('lineSample').max=D.n-1
  $('lineScope').textContent=keys.length+' selected line(s) · Source order · Possible gaps '+gaps+' · Off step '+irregular+
   ' · Filters and partial loads can create gaps. Sections use sample indices.'+(timingIssue?' Mixed timing.':'')
  buildMap();render()
 }
 $('prevLine').onclick=()=>load(keys[keys.indexOf(key)-1])
 $('nextLine').onclick=()=>load(keys[keys.indexOf(key)+1])
 $('navLine').onchange=()=>{
  const id=num('navLine')
  if($('navLine').value&&groups.has(id))return load(id)
  $('navLine').value=key;warn('Line absent from selection. Cursor unchanged.')
 }
 $('navPosition').oninput=()=>{$('openRecord').disabled=true}
 $('findPosition').onclick=()=>{
  const hits=positions.get(num('navPosition'))
  if(!$('navPosition').value||!hits)return warn('Position absent from selected line. Cursor unchanged.')
  i=hits[(hits.indexOf(i)+1)%hits.length];render()
 }
 $('navPosition').onkeydown=e=>{if(e.key==='Enter')$('findPosition').click()}
 $('lineRecord').oninput=()=>{i=num('lineRecord')-1;render()}
 $('lineSample').oninput=()=>{z=num('lineSample');render()}
 section.onclick=e=>{
  const [x,y]=point(section,e)
  i=Math.min(ids.length-1,first+Math.floor(x*Math.min(size,ids.length-first)))
  z=Math.min(D.n-1,Math.floor(y*D.n));render()
 }
 wave.onclick=e=>{z=Math.min(D.n-1,Math.floor(point(wave,e)[0]*D.n));render()}
 map.onclick=e=>{
  const [x,y]=point(map,e)
  let best=Infinity,hits=[]
  locations.forEach(([u,v],k)=>{
   const d=(x*480-u)**2+(y*256-v)**2
   if(d<best){best=d;hits=[k]}else if(d===best)hits.push(k)
  })
  if(best>18**2)return warn('No selected record here. Cursor unchanged.')
  i=hits[(hits.indexOf(i)+1)%hits.length];render()
  if(hits.length>1)warn(hits.length+' coincident or equally near records. Click again to cycle.')
 }
 $('openRecord').onclick=()=>{Z=z;linkTrace(ids[i]);closeLab();switchTab(5)}
 load(key)
}

function lineGeometryPanel(){
 const current=lineMapping(),origin=gatherOrigin()
 panel('2D line geometry',`<p>Choose two separate signed 32-bit header words by their first byte (1–237). Leave Line byte blank for one line. CDP is usually byte 21. Check the supplier’s layout.</p>
 <div class=row>${input('lineByte2D','Line byte',current?.line??'',1)}${input('posByte2D','CDP / trace byte',current?.position??21,1)}${input('step2D','Expected increment',current?.step??1,1)}</div>
 <div class=row><button class=primary id=apply2D>Apply and check</button><button id=clear2D>Clear mapping</button><button onclick="surveyPanel()">Survey scan</button></div>
 <div id=lineReview></div>`)
 function save(m){
  D.options={...D.options,line2D:m}
  if(origin)origin.options.line2D=m
  if([1,4,5].includes(tab))switchTab(tab)
 }
 $('clear2D').onclick=()=>{save(null);surveyPanel()}
 $('apply2D').onclick=()=>{
  const m=lineMapping({options:{line2D:{line:$('lineByte2D').value===''?null:num('lineByte2D'),position:num('posByte2D'),step:num('step2D')}}})
  if(!m||$('lineByte2D').validity.badInput)return warn('Choose non-overlapping four-byte words starting at 1–237 and a positive integer increment.')
  save(m);review(m)
 }
 function review(m){
  warn('')
  const {lines,summary:s,sample}=lineStats(m)
  $('lineReview').innerHTML=`<h3>Loaded records · ${s.lines.toLocaleString()} ${s.lines===1?'line':'lines'}</h3>
   ${cards([['Zero positions',s.zero],['Repeated records',s.repeats],['Possible missing positions',s.gaps]])}
   <p>Intervals outside the expected increment · ${s.irregular}. Gaps use sorted distinct nonzero positions within each line. Zero may be unset. Repeats can be normal prestack fold. ${isWindow()||D.region?'Partial survey. Gaps may be outside this extract.':''}</p>
   <div class=row>${m.line?input('lineId2D','Line ID',sample[0].id,1):''}<button id=linked2D class=primary>Navigate selection</button><button id=view2D>View loaded traces</button>${origin&&m.line?'<button id=full2D>Find line in original file</button>':''}</div>
   <small>Sections keep source order and all offsets. ${origin&&m.line?'Opening an original-file match replaces the workspace and unsaved edits.':''} ${lines.size>50?'First 50 lines shown. Enter any line ID above.':''}</small>
   <div style="overflow:auto"><table><tr><th>Line</th><th>Traces</th><th>First</th><th>Last</th><th>Zero</th><th>Repeats</th><th>Gaps</th><th>Off step</th></tr>
   ${sample.map(r=>'<tr>'+[r.id??'Single',r.traces,r.first,r.last,r.zero,r.repeats,r.gaps,r.irregular].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</table></div>`
  function select(full,navigate=false){
   const id=m.line?num('lineId2D'):null
   if(m.line&&(!$('lineId2D').value||!Number.isInteger(id)||id< -2147483648||id>2147483647))return warn('Enter a signed 32-bit line ID.')
   if(navigate)return lineNavigator(id)
   const query={lineOnly:true,word:m.line-1,id}
   if(full)return openGather(origin,query)
   if(!lines.has(id))return warn('Line is absent from the loaded records.')
   const ids=[]
   for(let j=0;j<D.count;j++)if(!m.line||raw(j,m.line)===id)ids.push(j)
   ids.sort((a,b)=>sourceId(a)-sourceId(b))
   usePool(ids,m.line?gatherLabel(query):'Single 2D line')
   if(tab!==1){sectionType=3;switchTab(1)}
  }
  $('linked2D').onclick=()=>select(false,true)
  $('view2D').onclick=()=>select(false)
  if($('full2D'))$('full2D').onclick=()=>select(true)
 }
 for(const id of ['lineByte2D','posByte2D','step2D'])$(id).oninput=()=>{$('lineReview').replaceChildren();warn('')}
 if(current)review(current)
}
function gatherLabel({word,id,line,lineOnly,receiver}){
 if(lineOnly)return '2D line byte '+(word+1)+' = '+id
 return (receiver?'Receiver XY '+receiver.join(' / ')+' (linear)':(word===20?'CDP':'Shot')+' byte '+(word+1)+' = '+id)+
  (line?' / Line byte '+(line.word+1)+' = '+line.id:' / All lines')
}
function openGather(origin,query){
 const label=query.fold?query.label:gatherLabel(query)
 const previous=D,job=decodeJob()
 panel('Search original file','<p id=gatherProgress>Reading trace headers…</p><progress max=100 value=0 id=gatherBar></progress><button id=cancelGather>Cancel</button>')
 const status=$('gatherProgress'),bar=$('gatherBar')
 function stop(){
  job.terminate()
  lab.removeEventListener('close',onClose)
 }
 function onClose(){if(!lab.open||!status.isConnected)stop()}
 function fail(message){
  stop()
  if(status.isConnected&&D===previous){status.textContent=message;bar.remove();$('cancelGather').textContent='Back'}
 }
 lab.addEventListener('close',onClose)
 $('cancelGather').onclick=()=>{stop();surveyPanel()}
 job.onerror=e=>fail(e.message||'Gather reader failed')
 job.onmessage=({data:d})=>{
  if(!status.isConnected||!lab.open||D!==previous)return stop()
  if(d.error)return fail(d.error)
  if('progress' in d){
   bar.value=d.progress
   status.textContent=d.matches==null?'Decoding gather…':d.matches.toLocaleString()+' matching traces · searching '+origin.total.toLocaleString()+' records'
   return
  }
  stop()
  d.mapping=origin.options.mapping
  d.gatherOnly=true
  d.lineExtract=!!query.lineOnly
  d.foldExtract=!!query.fold
  const selection=d.receiverQC?label+' / '+receiverSummary(d.receiverQC):label
  d.region='Whole-file '+selection+' · '+d.count+' matches from '+d.sourceTotal+' records'
  gatherOrigins.set(d,origin)
  closeLab();loadData(d)
  if(query.lineOnly||query.fold){
   usePool(pool,label)
   if(tab!==1){sectionType=3;switchTab(1)}
   return
  }
  const field=query.receiver||query.word===20?5:2
  usePool(pool.slice().sort((a,b)=>val(a,field)-val(b,field)||a-b),selection,!!query.receiver)
 }
 job.postMessage({f:origin.source,options:origin.options,overlay:true,
  lookup:{...query,total:origin.total,fixed:origin.fixed}})
}
function assessHeaders(code){
 const shot=gatherEvidence(1,2),cdp=gatherEvidence(3,5)
 const stacked=code===4,gather=[5,6,7].includes(code)
 const sort=['Unspecified','As recorded','CDP ensemble','Single-fold continuous','Horizontally stacked','Common source','Common receiver','Common offset','Common midpoint','Common conversion point'][code]||'Other'
 const conflict=(stacked||D.gridConfirmed)&&!!cdp.count||D.gridConfirmed&&gather||D.gatherOnly&&!D.lineExtract&&!D.foldExtract&&stacked
 const inference=conflict?'Conflicting evidence':stacked?'Stacked by sort code':
  cdp.count||shot.count||gather?'Likely prestack':volume?'Unique grid · stack status unknown':'Insufficient evidence'
 const mode=D.foldExtract?'Whole-file fold cell':D.lineExtract?'Whole-file line':gatherOrigins.has(D)?'Whole-file gather':D.gridConfirmed?'User selected stacked grid':D.gatherOnly?'User selected shot gathers':'Automatic'
 return {shot,cdp,sort,conflict,inference,mode}
}
// Binary header offsets are zero-based here. Keep unsigned 64-bit words exact in JSON.
function segyLayout(d){
 if(!d.bin||d.rev<2)return null
 const h=new DataView(d.bin),le=d.little
 const declared=h.getBigUint64(312,le),position=h.getBigUint64(320,le)
 const observed=d.sourceTotal??d.total??null,ext=h.getInt16(304,le)
 const countStatus=!declared?'Unknown':observed==null?'Pending':String(declared)===String(observed)?'Match':'Mismatch'
 const marker=h.getUint32(96).toString(16).padStart(8,'0')
 const notices=[]
 if(countStatus==='Mismatch')notices.push('Trace count mismatch. Header declares '+declared+', file layout gives '+observed+'. Check for truncation or extra records.')
 if(position&&ext>=0&&position!==BigInt(3600+3200*ext))notices.push('First trace offset disagrees with the extended text count.')
 if(position&&String(position)!==String(d.start))notices.push('Using a user offset instead of the declared first trace offset.')
 if(le&&!h.getUint32(96))notices.push('Little endian selected with no byte-order marker.')
 return {declaredTraces:declared?String(declared):null,countStatus,marker,
  declaredOffset:position?String(position):null,effectiveOffset:d.start,extendedTextCount:ext,
  surveyType:d.rev===2.1?h.getUint16(308,le):null,notices}
}
function layoutSummary(info){
 if(!info)return ''
 return 'Declared traces '+(info.declaredTraces??'unknown')+' · '+info.countStatus+
  ' · Marker '+info.marker+' · First trace offset '+info.effectiveOffset+
  (info.notices.length?' · '+info.notices.join(' '):'')
}
function importReview(code){
 const view=$('importReview')
 const geometry=volume?'3D grid':'Trace section'
 const scope=D.region?'Extracted region':isWindow()?'Loaded window':'Loaded data'
 const format=D.demo?'Demo':D.shape?escapeText(D.format||'NumPy'):D.su?'SU':'SEG-Y'
 const heading='<h3>Import assessment</h3><small>'+format+' · '+scope+' · '+D.count.toLocaleString()+' traces · '+geometry+'</small>'
 if(D.demo||D.shape||D.preview){
  view.innerHTML=heading+'<p>'+(D.preview?'Wait for loading to finish.':D.demo?'Synthetic demonstration.':'Array geometry only. Acquisition and stack status unknown.')+'</p>'
  return
 }
 const {shot,cdp,sort,conflict,inference,mode}=assessHeaders(code)
 view.innerHTML=heading+'<p><strong id=assessment>'+inference+'</strong> · '+mode+'<br>'+
  (D.su?'No binary sort code':'Sort '+code+' · '+sort)+' · QC mode '+headerMode(D)+'</p>'+
  cards([['Shots with multiple channels',shot.count],['CDPs with varying offsets',cdp.count]])+
  '<small>All loaded records. Counts exclude zero IDs and ignore nonpositive channel numbers. Offsets are signed. Reused IDs can mix lines. Check headers before interpreting or stacking.</small>'+
  (conflict?'<p class=notice>Verify the sort code, import mode and CDP assignments before using the grid.</p>':'')
 const layout=segyLayout(D)
 if(layout)view.insertAdjacentHTML('beforeend','<p class=notice>'+escapeText(layoutSummary(layout))+'</p>')
 const activeLine=shotLineByte()
 view.insertAdjacentHTML('beforeend','<h3>Shot navigation and acquisition QC</h3>'+
  '<p id=shotGrouping>'+(activeLine?'Grouped by line byte '+activeLine+' and shot ID':'Grouped by shot ID only')+'</p>'+
  '<div class=row>'+input('shotLine','Line start byte',activeLine||'',1)+
  '<button id=groupByLine>Group shots by line</button><button id=groupByShot>Shot ID only</button></div>'+
  '<small>Signed 32-bit word, one-based. Zero includes unset values. Applies to all lines, independently of the selection below. Check your supplier’s header layout.</small><h3>Select traces</h3>')
 $('groupByLine').onclick=()=>applyShotGrouping()
 $('groupByShot').onclick=()=>applyShotGrouping(true)
 const origin=gatherOrigin()
 if(isWindow()||D.region)view.insertAdjacentHTML('beforeend','<p class=notice>Inspect gather uses only loaded records and may omit matches elsewhere in the original file.</p>')
 view.insertAdjacentHTML('beforeend','<div class=row><label>Gather '+choice('gatherKey',['Shot by channel','CDP by signed offset','Receiver XY by signed offset'],shot.count||!cdp.count?0:1)+'</label>'+
  input('gatherId','Header ID',shot.example??cdp.example??'',1)+'</div>'+
  '<div id=receiverFields hidden><div class=row>'+input('receiverX','Scaled receiver X')+input('receiverY','Scaled receiver Y')+'</div>'+
  '<small>Bytes 81 and 85, scalar 71. Exact pair in file units. Requires coordinate code 1. Verify the CRS and length units. A zero pair is excluded.</small>'+
  '<p id=receiverStatus role=status></p></div>'+
  '<div class=row>'+input('lineWord','Line byte (optional)','',1)+input('lineValue','Line ID','',1)+'</div>'+
  '<small>Verify the first byte of a signed 32-bit trace header word (1–237). Blank pair includes all lines. Zero also matches unset words. Counts above cover all lines.</small>'+
  '<div class=row><button id=inspectGather>Inspect gather</button></div><small>Replaces the selection with matching loaded traces. Equal values keep file order.</small>')
 $('gatherKey').onchange=()=>{
  const receiver=num('gatherKey')===2
  $('gatherId').parentElement.hidden=receiver
  $('receiverFields').hidden=!receiver
  warn('')
  if(!receiver){$('gatherId').value=(num('gatherKey')?cdp:shot).example??'';return}
  const qc={checked:0,zero:0,units:0}
  let example=null
  for(let j=0;j<D.count;j++){
   const xy=receiverXY(H,j*240,D.little,qc)
   if(xy&&(!example||j===trace))example=xy
  }
  $('receiverX').value=example?.[0]??''
  $('receiverY').value=example?.[1]??''
  $('receiverStatus').textContent='Loaded, all lines / '+receiverSummary(qc)
 }
 function selectGather(full){
  let query
  try{query=gatherQuery()}catch(e){return warn(e.message)}
  if(full)return openGather(origin,query)
  const {word,id,line,receiver}=query,secondary=receiver||word===20?5:2,ids=[]
  const qc={checked:0,zero:0,units:0}
  for(let j=0;j<D.count;j++){
   if(line&&raw(j,line.word+1)!==line.id)continue
   if(receiver){
    const xy=receiverXY(H,j*240,D.little,qc)
    if(xy&&xy[0]===receiver[0]&&xy[1]===receiver[1])ids.push(j)
   }else if(raw(j,word+1)===id)ids.push(j)
  }
  if(receiver&&!ids.length)return warn('No matching receiver in loaded records. '+receiverSummary(qc))
  if(!ids.length)return warn('This ID or line combination is absent from the loaded records.')
  ids.sort((a,b)=>val(a,secondary)-val(b,secondary)||a-b)
  usePool(ids,gatherLabel(query)+(receiver?' / '+receiverSummary(qc):''),!!receiver)
  if(tab!==1){sectionType=3;switchTab(1)}
 }
 $('inspectGather').onclick=()=>selectGather(false)
 if(origin){
  view.insertAdjacentHTML('beforeend','<button class=primary id=searchGather>Search entire file</button><p>Reads original records across all windows. Opening a match replaces this workspace, including unsaved edits and picks. Save your work first.</p>')
  $('searchGather').onclick=()=>selectGather(true)
 }
}
// Snapshot the loaded records, independently of the active trace selection.
function surveyFacts(code,hints){
 const d=D,opt=d.options||{},headers=!d.shape&&!d.demo,flags=[]
 const bin=d.bin&&new DataView(d.bin),layout=d.layout
 const total=layout?layout.dims[0]*layout.dims[1]:d.sourceTotal??d.total??d.count
 const segy=segyLayout(d)
 if(segy)flags.push(...segy.notices)
 const scope=d.preview?'Preview':d.region?'Extract':isWindow()?'Window':d.demo?'Synthetic':segy?.countStatus==='Mismatch'?'Count mismatch':'Complete input'
 const format=d.demo?'Demo':d.format||(d.shape?'NumPy':d.su?'SU':'SEG-Y')
 let zgy=null
 if(d.format==='ZGY')try{zgy=JSON.parse(d.text)}catch{flags.push('ZGY metadata unavailable.')}
 const gather=headers&&!d.preview?assessHeaders(code):null
 const units=new Set()
 let minUs=Infinity,maxUs=0,missing=0,minDelay=Infinity,maxDelay=-Infinity
 if(headers)for(let j=0;j<d.count;j++){
  units.add(raw(j,89,2))
  const us=val(j,17),delay=traceStart(j)
  if(us){minUs=Math.min(minUs,us);maxUs=Math.max(maxUs,us)}else missing++
  minDelay=Math.min(minDelay,delay);maxDelay=Math.max(maxDelay,delay)
 }
 const unitNames=[...units].sort((a,b)=>a-b).map(u=>['Unset','Linear','Arc seconds','Decimal degrees','DMS'][u]||'Unknown ('+u+')')
 const measurement=bin?['Unset','Metres','Feet'][bin.getUint16(54,d.little)]||'Unknown':null
 const coordinates={traceUnits:unitNames,measurement,crsHints:hints,
  zgyDimension:zgy?.horizontalDimension??null,horizontalToSI:zgy?.horizontalToSI??null}
 const length=d.n,step=d.depthStep||d.dt||null
 const start=d.depthStep?d.depthOrigin:d.dt?originTime:null
 const vertical={domain:d.depthStep?'Depth':d.dt?'Time':'Sample index',unit:d.depthStep?'m':d.dt?'ms':null,
  start,step,end:step&&!d.variable?start+(length-1)*step:null,samples:length,variable:!!d.variable,
  basis:opt.axes?'NumPy sidecar':timingIssue?'Conflicting timing':opt.interval?'User interval':d.depthStep||d.dt?
   headers?maxUs?'Trace headers'+(missing?' with fallback':''):'Binary header':d.demo?'Synthetic':'Array metadata':'Index only',
  zgyDomain:zgy?.vertical??null,verticalToSI:zgy?.verticalToSI??null,
  traceIntervalUs:maxUs?[minUs,maxUs]:null,traceDelayMs:headers?[minDelay,maxDelay]:null,missingIntervals:headers?missing:null,
  binaryIntervalUs:d.binaryDt?d.binaryDt*1000:null,binarySamples:d.binaryN??null,
  intervalConflicts:d.intervalConflicts||0,lengthConflicts:d.lengthConflicts||0}
 const unmapped=d.su&&!d.mapping
 const axis=a=>({min:a[0],max:a.at(-1),distinct:a.length})
 const mapping=headers&&!unmapped?(validMap(d.mapping)?d.mapping:[189,193]):null
 const m=lineMapping(d),stats2D=m?lineStats(m):null
 const line2D=stats2D?{...stats2D.summary,firstLines:stats2D.sample}:null
 if(line2D?.zero)flags.push('Zero 2D positions (possibly unset) · '+line2D.zero)
 if(line2D?.gaps)flags.push('Possible missing positions within loaded lines · '+line2D.gaps)
 if(line2D?.irregular)flags.push('Intervals outside the expected 2D increment · '+line2D.irregular)
 const geometry={line2D,view:volume?'3D grid':'Trace section',
  basis:opt.axes?'NumPy sidecar':d.demo?'Synthetic':unmapped?'Unmapped SU':headers?'Trace header words':d.bins?'Parquet columns':
   zgy&&!d.indexAxes?'ZGY annotations':d.indexAxes?'ZGY with index fallback':'Array indices',
  mapping,mappingBasis:mapping?d.su||mapping[0]!==189||mapping[1]!==193?'Custom':'Standard':null,
  inline:unmapped?null:axis(Y),crossline:unmapped?null:axis(X),
  emptyObservedBins:volume?Y.length*X.length-d.count:null,
  assessment:gather?.inference??'Unknown',importMode:gather?.mode??null,
  sortCode:bin?code:null,shotLineByte:shotLineByte()||null,qcMode:headerMode(d)}
 if(d.preview||d.region||isWindow())flags.push('Only loaded records were checked.')
 if(timingIssue)flags.push('Timing conflicts prevent a shared time axis.')
 if(vertical.intervalConflicts)flags.push(vertical.intervalConflicts+' trace intervals disagree with the binary header.')
 if(vertical.lengthConflicts)flags.push(vertical.lengthConflicts+' trace lengths disagree with the active fixed layout.')
 if(missing)flags.push(missing+' trace intervals are unset.')
 if(d.variable)flags.push('Variable records. Sample count is the padded maximum.')
 if(gather?.conflict)flags.push('Gather evidence conflicts with the stacked layout or import mode.')
 if(unmapped)flags.push('SU grid words have not been mapped.')
 if(d.indexAxes)flags.push('Missing ZGY annotation step. Check the index axes.')
 if(units.size>1)flags.push('Coordinate unit codes vary across the loaded records.')
 if(d.missingBricks)flags.push(d.missingBricks+' missing ZGY bricks.')
 return {schema:'seis3d.survey.v1',name:d.name,format,scope,segy,arrayAxes:opt.axes??null,region:d.region||null,
  counts:{source:total,loaded:d.count,selected:pool.length},
  sourceRange:d.region?null:[(d.offset||0)+1,(d.offset||0)+d.count],
  encoding:{...(d.arrayOrder?{arrayOrder:d.arrayOrder}:{}),revision:bin?d.rev:zgy?.revision??null,byteOrder:headers||format==='NumPy'?d.little?'Little':'Big':null,
   sampleFormat:zgy?.storage??(headers||format==='NumPy'?d.fmt:null)},
  overrides:{intervalUs:opt.interval||null,samples:opt.n||null,firstTraceByte:opt.start?opt.start+1:null,
   format:opt.fmt||null,revision:opt.rev??null,byteOrder:bin&&opt.little!=null?opt.little?'Little':'Big':null},
  vertical,geometry,coordinates,flags}
}
// Keep detached survey evidence in this tab only. Never retain a dataset or File.
const surveyPins=[]
let nextPin=1
function pinSurvey(f){
 if(f.scope==='Preview')return warn('Wait for loading to finish.')
 surveyPins.push({id:nextPin++,survey:JSON.parse(JSON.stringify(f))})
 projectReview(surveyPins.length-1,true)
}
// Fingerprint the loaded selection, including its record order. Bound each
// Web Crypto copy even for an extract with hundreds of MB of samples.
async function viewFingerprint(settings){
 const d=D,grid=G
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))
 const ids=Float64Array.from({length:d.count},(_,j)=>sourceId(j))
 const parts=[settings,d.name,d.format,d.su,d.demo,d.region,d.offset,d.total,d.sourceTotal,d.layout,
  d.mapping,d.options?.axes,d.n,d.dt,originTime,d.depthOrigin,d.depthStep,d.fmt,d.little,d.rev]
 for(const a of [new Float64Array(Y),new Float64Array(X),volume?grid:new Int32Array(0),ids,d.headers,d.values]){
  parts.push(a.byteLength)
  const block=4*1024*1024
  for(let i=0;i<a.byteLength;i+=block){
   parts.push(await digest(new Uint8Array(a.buffer,a.byteOffset+i,Math.min(block,a.byteLength-i))))
   if(d!==D||grid!==G)throw Error('Survey changed. Reopen Project.')
  }
 }
 return (await digest(new TextEncoder().encode(JSON.stringify(parts)))).join('.')
}

function viewControls(){
 return ` <p><small>Saving retains filename, position, display settings and a data fingerprint on this device. Reopen the same data to restore. Clear slots on shared devices.</small></p>
 <div class=row style="flex-wrap:wrap"><select id=viewSlot aria-label="Saved view slot" style="width:auto"><option value=1>View 1</option><option value=2>View 2</option><option value=3>View 3</option></select>
 <button id=saveView>Save view</button><button id=restoreView class=primary>Restore</button><button id=removeView>Clear slot</button></div>
 <p id=viewStatus role=status style="overflow-wrap:anywhere"></p>`
}
function viewManager(){
 panel('Saved survey views',`<div id=viewManager>
 <div class=scopeLine>Current survey · <strong>${escapeText(D.name)}</strong></div>
 <h3>View slots · This browser</h3>
 <div id=viewRows role=group aria-label="Saved survey views"></div>
 ${viewControls()}
 <small>Restore checks the loaded region, samples, headers and source order. Reopen the same files and region first. Pan offsets use screen pixels.</small>
 </div><div class=actions><button onclick="closeLab();$('file').click()">Open survey…</button><button class=push onclick="closeLab()">Close</button></div>`)
 savedViews()
}
function savedViews(){
 const slot=$('viewSlot'),save=$('saveView'),restore=$('restoreView'),remove=$('removeView'),status=$('viewStatus')
 const key=()=>'seis3d.view.v1.'+slot.value
 const available=()=>volume&&!D.preview&&!processed&&!overlayData&&!depthVelocity&&!!globalThis.crypto?.subtle
 const plain=()=>!reference||comparison==='a'
 const canSave=()=>available()&&at(B,A)>=0&&(
  tab===0&&$('mode').selectedIndex!==3||
  tab===1&&plain()&&(sectionType===4||style===0&&[0,1].includes(sectionType)))
 const viewType=v=>v.version===1?$('mode').options[v.mode].text:
  ({0:'Inline',1:'Crossline',4:'Horizontal slice'})[v.section]
 function valid(v){
  const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
  return (v?.version===1||v?.version===2&&[0,1,4].includes(v.section)&&Number.isFinite(v.clip)&&v.clip>0)&&typeof v.name==='string'&&typeof v.fingerprint==='string'&&
   (v.extent===undefined||validExtent(v.extent))&&[0,1,2,4].includes(v.mode)&&[v.il,v.xl].every(Number.isFinite)&&
   Number.isSafeInteger(v.source)&&v.source>0&&Number.isSafeInteger(v.sample)&&v.sample>=0&&
   typeof v.flip==='boolean'&&Number.isInteger(v.gain)&&range(v.gain,5,500)&&
   Number.isInteger(v.vert)&&range(v.vert,25,250)&&Number.isInteger(v.palette)&&
   !!ramps[v.palette]&&typeof v.colors==='string'&&range(v.zoom,.3,64)&&
   range(v.pitch,.05,1.52)&&[v.yaw,v.dx,v.dy].every(x=>range(x,-1e7,1e7))
 }
 let raw,view
 function refreshRows(){
  const rows=$('viewRows')
  if(!rows)return
  rows.replaceChildren()
  for(const option of slot.options){
   const button=document.createElement('button')
   const selected=option.value===slot.value
   let label='Empty slot',type='—',position='—'
   const text=localStorage.getItem('seis3d.view.v1.'+option.value)
   if(text!==null){
    label='Unreadable view'
    try{
     const v=JSON.parse(text)
     if(valid(v)){
      label=v.name;type=viewType(v);position='IL '+v.il+' · XL '+v.xl+' · Sample '+v.sample
     }
    }catch{}
   }
   for(const value of [option.text,label,type,position]){
    const cell=document.createElement('span')
    cell.textContent=value;button.append(cell)
   }
   button.setAttribute('aria-pressed',String(selected))
   button.onclick=()=>{
    if(slot.disabled)return
    slot.value=option.value;refreshSlot()
    rows.children[slot.selectedIndex].focus()
   }
   rows.append(button)
  }
 }
 function refreshSlot(){
  save.disabled=restore.disabled=remove.disabled=true
  view=null
  try{raw=localStorage.getItem(key());refreshRows()}catch{status.textContent='Local storage unavailable.';return}
  save.disabled=!canSave()
  save.textContent=raw===null?'Save view':'Replace view'
  remove.disabled=raw===null
  if(raw!==null)try{view=JSON.parse(raw)}catch{}
  restore.disabled=!available()||!valid(view)
  status.textContent=(raw===null?'Empty slot':valid(view)?
   view.name+' · '+viewType(view)+' · IL '+view.il+' · XL '+view.xl+' · Sample '+view.sample+' · Source '+view.source+
   (view.extent?' · Region '+extentLabel(view.extent)+' · Recall bounds in Survey scan after indexing.':''):
   'Unreadable view. Clear or replace it.')+(canSave()?'':' · Select a populated raw 3D view, density inline, crossline or horizontal slice without overlays or depth conversion.')
 }
 async function change(action){
  const name=key()
  slot.disabled=save.disabled=restore.disabled=remove.disabled=true
  status.textContent='Checking loaded records…'
  try{
   const palette=$('palette').selectedIndex
   const settings=action==='save'?{version:1,name:D.name,mode:$('mode').selectedIndex,il:Y[A],xl:X[B],
    sample:Z,source:sourceId(at(B,A)),gain:num('gain'),vert:num('vert'),flip:$('flip').checked,
    palette,colors:JSON.stringify(ramps[palette]),zoom,yaw,pitch,dx,dy}:{...view}
   if(action==='save'&&isReview())settings.review={...review}
   if(action==='save'&&tab===1)Object.assign(settings,{version:2,section:sectionType,mode:0,clip})
   if(action==='save'&&D.region&&validExtent(D.extent))settings.extent=D.extent
   delete settings.fingerprint
   const fingerprint=action==='clear'?null:await viewFingerprint(settings)
   if(!lab.open||slot!==$('viewSlot'))return
   if(localStorage.getItem(name)!==raw)throw Error('Slot changed in another tab. Check it again.')
   if(action==='clear')localStorage.removeItem(name)
   else if(action==='save'){
    const v={...settings,fingerprint}
    if(!canSave()||!valid(v))throw Error('This view cannot be saved.')
    localStorage.setItem(name,JSON.stringify(v))
   }else{
    const v=view,a=Y.indexOf(v.il),b=X.indexOf(v.xl)
    if(!available()||v.name!==D.name||v.fingerprint!==fingerprint||v.sample>=D.n||
       a<0||b<0||at(b,a)<0||sourceId(at(b,a))!==v.source)
     throw Error('Survey mismatch. Reopen the same source, axes and loaded region.')
    if(JSON.stringify(ramps[v.palette])!==v.colors)throw Error('The saved palette has changed.')
    if(v.version===2&&!plain())throw Error('Switch to the primary survey before restoring a section.')
    linkTrace(at(b,a));Z=v.sample
    if(v.version===1)$('mode').selectedIndex=v.mode
    if(v.version===1&&v.mode===4)review=reviewOptions(v.review)
    $('palette').selectedIndex=v.palette
    $('gain').value=v.gain;$('vert').value=v.vert;$('flip').checked=v.flip
    if(v.version===2){sectionType=v.section;style=0;clip=v.clip;if(backup)originalClip=clip;pencil=false}
    closeLab();switchTab(v.version===2?1:0)
    zoom=v.zoom;yaw=v.yaw;pitch=v.pitch;dx=v.dx;dy=v.dy;paint()
    say('Restored view · Source trace '+v.source+' · Sample '+Z)
    return
   }
   refreshSlot()
   status.textContent=(action==='save'?'Saved · ':'Cleared · ')+status.textContent
  }catch(e){
   if(!lab.open||slot!==$('viewSlot'))return
   refreshSlot()
   status.textContent=e.message
  }finally{slot.disabled=false}
 }
 save.onclick=()=>change('save')
 restore.onclick=()=>change('restore')
 remove.onclick=()=>change('clear')
 slot.onchange=refreshSlot
 refreshSlot()
}

function projectReview(focusIndex=null,added=false,differences=false){
 $('projectCount').textContent=surveyPins.length
 const count=surveyPins.length
 panel('Project surveys',`<div id=projectReview>
 <div class=row><button id=pinCurrent class=primary>Pin current survey</button>
 <button id=openRecovery onclick="recoveryPanel()">Project recovery…</button>
 <button id=saveProject ${count?'':'disabled'}>Download project JSON</button>
 <label><input type=checkbox id=changesOnly ${count>1?'':'disabled'}> Differences only</label></div>
 <p>Current survey · <strong>${escapeText(D.name)}</strong></p>
 <details id=viewShelf><summary style="cursor:pointer">Saved survey views · this browser</summary>
 ${viewControls()}</details>
 <small>Pins capture metadata only. Reloading clears this list. Downloads include filenames and CRS hints. Matching labels alone cannot verify alignment.</small>
 <p id=projectStatus role=status></p>
 <div id=projectScroll tabindex=0 role=region aria-label="Survey comparison" ${count?'':'hidden'}></div></div>`)
 savedViews()
 $('pinCurrent').onclick=()=>surveyPanel('pin')
 $('saveProject').onclick=()=>download(new Blob([JSON.stringify({schema:'seis3d.project.v1',entries:surveyPins},null,2)],{type:'application/json'}),'seis3d-project.json')
 if(!count){
  $('projectStatus').textContent='Pin a survey, then open another file and pin it here to compare.'
  $('pinCurrent').focus()
  return
 }
 const span=a=>a?[a.min,a.max].join(' … ')+' ('+a.distinct+' distinct)':null
 const units=c=>[c.traceUnits.join(', '),c.measurement,c.zgyDimension===1?'Length':c.zgyDimension===2?'Angular':null].filter(Boolean).join(' · ')||null
 const fields=[
  ['Format',s=>s.format],['Revision',s=>s.encoding.revision],['Byte order',s=>s.encoding.byteOrder],
  ['Sample format',s=>s.encoding.sampleFormat],['Count check',s=>s.segy?.countStatus],
  ['Scope',s=>s.scope],['Source records',s=>s.region||s.sourceRange?.join(' … ')],
  ['Source traces',s=>s.counts.source],['Loaded',s=>s.counts.loaded],['Selected',s=>s.counts.selected],
  ['View',s=>s.geometry.view],['Assessment',s=>s.geometry.assessment],['QC mode',s=>s.geometry.qcMode],
  ['Axis basis',s=>s.geometry.basis],['Grid bytes',s=>s.geometry.mapping?.join(' / ')],
  ['Inline or row',s=>span(s.geometry.inline)],['Crossline or column',s=>span(s.geometry.crossline)],
  ['Empty bins',s=>s.geometry.emptyObservedBins],['2D lines',s=>s.geometry.line2D?.lines],
  ['Line / position bytes',s=>s.geometry.line2D?(s.geometry.line2D.line??'Single')+' / '+s.geometry.line2D.position:null],
  ['Shot line byte',s=>s.geometry.shotLineByte],
  ['Domain',s=>s.vertical.domain],['ZGY domain',s=>s.vertical.zgyDomain],['Vertical unit',s=>s.vertical.unit],['Sampling basis',s=>s.vertical.basis],
  ['Samples',s=>s.vertical.samples],['Start',s=>s.vertical.start],['Step',s=>s.vertical.step],['End',s=>s.vertical.end],
  ['XY units',s=>units(s.coordinates)],['Horizontal to SI',s=>s.coordinates.horizontalToSI],
  ['CRS hints',s=>s.coordinates.crsHints.join(', ')||null],['Warnings',s=>s.flags.join(' ')||'None reported']
 ]
 const rows=fields.map(([label,read])=>{
  const values=surveyPins.map(({survey})=>read(survey)??null)
  return {label,values,different:new Set(values).size>1}
 }).filter(row=>row.values.some(v=>v!==null))
 const changes=rows.filter(r=>r.different).length
 const scroller=$('projectScroll')
 scroller.innerHTML=`<table aria-label="Pinned survey metadata"><thead><tr><th scope=col>Survey</th>
 ${surveyPins.map(({id,survey:s})=>`<th scope=col><span>#${id}</span> ${escapeText(s.name)}
 <button aria-label="Remove pin ${id}" data-remove="${id}">Remove</button></th>`).join('')}</tr></thead>
 <tbody>${rows.map(({label,values,different})=>`<tr class="${different?'diff':'same'}"><th scope=row>${label}</th>${values.map(v=>'<td>'+escapeText(v??'—')+'</td>').join('')}</tr>`).join('')}</tbody></table>`
 function filter(){
  scroller.classList.toggle('changes',$('changesOnly').checked)
  $('projectStatus').textContent=count+' pinned · '+(count===1?'Pin another survey to compare.':changes+' of '+rows.length+' fields differ.')+' Dashes indicate unavailable values.'
 }
 $('changesOnly').checked=count>1&&differences
 $('changesOnly').onchange=filter
 filter()
 const buttons=scroller.querySelectorAll('[data-remove]')
 buttons.forEach((b,i)=>b.onclick=()=>{
  surveyPins.splice(i,1)
  projectReview(Math.min(i,surveyPins.length-1),false,$('changesOnly').checked)
 })
 if(added){
  scroller.scrollLeft=scroller.scrollWidth
  scroller.focus({preventScroll:true})
 }else if(focusIndex!=null)buttons[focusIndex].focus()
 else $('pinCurrent').focus()
}
function surveyInformation(f){
 const {geometry:g,vertical:v,coordinates:c,encoding:e,counts:n}=f
 const fmt=x=>x==null?'—':Number.isInteger(x)?String(x):numberText(x)
 const span=a=>a?fmt(a.min)+' … '+fmt(a.max)+' ('+a.distinct.toLocaleString()+' distinct)':'Unmapped'
 const range=a=>a?a.map(fmt).join(' … '):'—'
 const rows=items=>'<dl>'+items.map(([label,x])=>'<dt>'+escapeText(label)+'</dt><dd>'+escapeText(x??'—')+'</dd>').join('')+'</dl>'
 const labels={intervalUs:'Interval (µs)',samples:'Samples',firstTraceByte:'First trace byte',format:'Format',revision:'Revision',byteOrder:'Byte order'}
 const overrides=Object.entries(f.overrides).filter(([,v])=>v!=null).map(([k,v])=>labels[k]+' = '+v)
 const grid=g.basis.includes('indices')
 const horizontal=c.zgyDimension===1?'Length':c.zgyDimension===2?'Angular':'Unknown'
 panel('Survey information',`<div id=surveyFacts>
 <strong>${escapeText(f.name)}</strong> · ${escapeText(f.format)} · ${f.scope}
 ${cards([['Source traces',n.source.toLocaleString()],['Loaded',n.loaded.toLocaleString()],['Selected',n.selected.toLocaleString()]])}
 <small>Ranges and checks cover loaded records, including those outside the selection. CRS hints are unverified.</small>
 ${f.flags.length?'<ul class=notice>'+f.flags.map(x=>'<li>'+escapeText(x)+'</li>').join('')+'</ul>':''}
 <div class=factGrid>
 <section><h3>Source and layout</h3>${rows([
 ['Source records',f.region||f.sourceRange.join(' … ')],['Revision',e.revision],['Byte order',e.byteOrder],
 ...(f.segy?[['Declared traces',f.segy.declaredTraces??'Unknown'],['Count check',f.segy.countStatus],
 ['Byte marker',f.segy.marker],['Declared offset',f.segy.declaredOffset],['Effective offset',f.segy.effectiveOffset],
 ['Extended text count',f.segy.extendedTextCount],['Survey type code',f.segy.surveyType]]:[]),
 ...(e.arrayOrder?[['Array order',e.arrayOrder],['Sample layout','Samples last']]:[]),
 ...(f.arrayAxes?[['Axis file',f.arrayAxes.file],['IL origin / step',f.arrayAxes.inline.join(' / ')],['XL origin / step',f.arrayAxes.crossline.join(' / ')]]:[]),
 ['Sample format',e.sampleFormat],['Layout overrides',overrides.join(', ')||'None recorded']])}</section>
 <section><h3>Vertical axis</h3>${rows([
 ['Domain',v.domain+(v.unit?' ('+v.unit+')':'')],['Basis',v.basis],['Samples',v.samples],
 ['Start / step / end',[v.start,v.step,v.end].map(fmt).join(' / ')],...(f.format==='ZGY'?[['ZGY domain',v.zgyDomain],['Vertical to SI',fmt(v.verticalToSI)]]:[]),
 ['Binary samples',v.binarySamples],
 ['Binary interval (µs)',fmt(v.binaryIntervalUs)],['Trace interval (µs)',range(v.traceIntervalUs)],['Delay (ms)',range(v.traceDelayMs)]])}</section>
 <section><h3>Loaded geometry</h3>${rows([
 ['View',g.view],['Axis basis',g.basis],['Grid bytes',g.mapping?g.mappingBasis+' · '+g.mapping.join(' / '):null],
 [grid?'Row index':'Inline',span(g.inline)],[grid?'Column index':'Crossline',span(g.crossline)],
 ...(g.line2D?[['Line / position bytes',(g.line2D.line??'Single')+' / '+g.line2D.position],
 ['Lines / increment',g.line2D.lines+' / '+g.line2D.step],['Repeats / gaps',g.line2D.repeats+' / '+g.line2D.gaps]]:[]),
 ['Empty observed bins',g.emptyObservedBins],['Line grouping byte',g.shotLineByte]])}</section>
 <section><h3>Interpretation and units</h3>${rows([
 ['Import mode',g.importMode],['Sort code',g.sortCode],['Assessment',g.assessment],['QC mode',g.qcMode],
 ['Trace XY',c.traceUnits.join(', ')||null],['Measurement',c.measurement],
 ...(f.format==='ZGY'?[['Horizontal',horizontal],['To SI',fmt(c.horizontalToSI)]]:[]),
 ['CRS hints',c.crsHints.join(', ')||null]])}</section></div>
 <div class=row><button class=primary id=pinToProject>Pin to project</button><button id=saveFacts>Download survey JSON</button><button onclick="surveyPanel()">Survey scan</button><button onclick="qc()">Run QC</button></div></div>`)
 $('pinToProject').onclick=()=>pinSurvey(f)
 $('saveFacts').onclick=()=>download(new Blob([JSON.stringify(f,null,2)],{type:'application/json'}),'survey-information.json')
}
function surveyPanel(information=false){
 let code=D.bin?new DataView(D.bin).getInt16(28,D.little):0
 let hints=Array.from(new Set(D.text.match(/\b(?:EPSG\s*[:=]?\s*\d{4,6}|UTM\s*(?:ZONE\s*)?\d{1,2}\s*[NS]?\b|WGS[ _-]?84|NAD[ _-]?83)/gi)||[])).slice(0,6)
 if(information==='pin')return pinSurvey(surveyFacts(code,hints))
 if(information===true)return surveyInformation(surveyFacts(code,hints))
 const codes=new Set()
 if(!D.shape&&!D.demo)for(let j=0;j<D.count;j++)codes.add(raw(j,89,2))
 let units=unique([...codes]).map(i=>['Unset','Linear','Arc seconds','Degrees','DMS'][i]||'Unknown')
 let details=D.demo?'Synthetic survey':D.shape?D.indexAxes?'Missing ZGY annotation step · check index axes.':D.format==='ZGY'?'ZGY annotation axes · see Headers for control points and units.':D.bins?'Parquet inline and crossline columns.':D.options?.axes?'NumPy axes from '+D.options.axes.file:'Array axes follow storage order.':(D.little?'Little':'Big')+' endian · sort code '+code+' · coordinate units '+units.join(', ')+'.'
 let name=D.region?'Extract':isWindow()?'Loaded window':volume?'3D grid':'Trace section'
 let mapping=D.mapping||[189,193]
 panel('Survey scan',`<p>${escapeText(D.name)} · ${name}<br>${escapeText(details)}</p>
 ${cards([['Traces in view',D.count.toLocaleString()],['Interval',D.depthStep?D.depthStep+' m':D.dt?D.dt+' ms':timingIssue?'Mixed':'Samples'],['Start',D.depthStep?D.depthOrigin+' m':D.dt?originTime+' ms':'Index 0']])}
 <button onclick="surveyPanel(true)">Survey information &amp; JSON</button>
 ${!D.demo&&!D.shape&&!D.preview?'<button id=lines2D onclick="lineGeometryPanel()">2D line geometry</button>':''}
 <section id=importReview></section>
 <p>Text header CRS hints · ${escapeText(hints.join(' · ')||'None identified')}. Confirm the datum and zone before mapping.</p><button onclick="surveyLocation()">Earth map</button>
 ${D.shape?'':'<div class=row>'+input('ilbyte','Inline byte',mapping[0],1)+input('xlbyte','Crossline byte',mapping[1],1)+'<button onclick="inspectGrid()">Scan</button></div><small>1-based, signed 32-bit words. Common pairs are 189 / 193 and 9 / 21. Check the header documentation.</small>'}
 ${gridFootprint()}
 <div id=geometryResult></div>
 ${!D.shape?'<div class=row><label><input id=stacked type=checkbox '+(D.gridConfirmed?'checked':'')+'> I verified this is a stacked grid</label><button onclick="mapGeometry()">Apply mapping</button></div>':''}
 <div id=indexTools></div><div class=row><button onclick="closeLab();switchTab(2)">Read headers</button><button onclick="headerReport()">Download text</button></div>`)
 importReview(code)
 if(D.su&&!D.mapping)$('geometryResult').textContent='SU bytes 189 and 193 may contain floating-point d2 and f2. Verify both words before scanning.'
 else inspectGrid()
 if((D.source&&isWindow()||D.region&&fileIndex)&&!D.variable&&!D.gatherOnly&&(code!=5||D.gridConfirmed)&&(!D.shape||D.shape.length==3)){
  $('indexTools').innerHTML='<h3>Whole-file access</h3><p>Index trace positions, then read a bounded region at full resolution. The original file stays local. Switching regions resets this workspace.</p><button id=indexBtn onclick="indexSource()">Index whole file</button><div id=indexProgress></div>'
  if(fileIndex)regionControls()
 }
}
function headerReport(){download(new Blob([D.text],{type:'text/plain'}),'text-header.txt')}
function mappingInput(){
 let m=D.shape?[189,193]:[num('ilbyte'),num('xlbyte')]
 if(!validMap(m))throw Error('Choose two non-overlapping 4-byte words within bytes 1–240')
 return m
}
function gridStats(m){
 let xs=new Set(),ys=new Set(),pairs=new Set(),gaps=0
 let examples=[]
 for(let j=0;j<D.count;j++){
  let y=D.shape?val(j,20):raw(j,m[0]),x=D.shape?val(j,21):raw(j,m[1])
  xs.add(x);ys.add(y);pairs.add(y+','+x)
  if(j<3||j==Math.floor(D.count/2)||j>=D.count-2)examples.push([metric(j,-1),y,x,D.shape?'—':val(j,1),D.shape?'—':val(j,5)])
 }
 let xx=unique(xs),yy=unique(ys),cells=xx.length*yy.length
 for(let arr of [xx,yy])for(let k=2;k<arr.length;k++)if(arr[k]-arr[k-1]!=arr[1]-arr[0])gaps++
 return {xx,yy,cells,duplicates:D.count-pairs.size,empty:cells-pairs.size,gaps,examples}
}
function inspectGrid(){
 try{
  let {xx,yy,duplicates,empty,gaps,examples,cells}=gridStats(mappingInput())
  let span=a=>a[0]+' … '+a.at(-1)
  $('geometryResult').innerHTML=cards([['Inlines · '+yy.length,span(yy)],['Crosslines · '+xx.length,span(xx)],['Occupancy',((cells-empty)/cells*100).toFixed(1)+'%']])+
  '<p class="'+(duplicates||empty||gaps?'notice':'hint')+'">'+duplicates.toLocaleString()+' repeat traces · '+empty.toLocaleString()+' empty intersections · '+gaps+' irregular increments. Missing whole lines are excluded.</p><div class=horizontal><table><tr><th>Trace</th><th>IL</th><th>XL</th><th>Shot</th><th>Offset</th></tr>'+examples.map(row=>'<tr><td>'+row.join('</td><td>')+'</td></tr>').join('')+'</table></div>'
  warn('')
 }catch(e){$('geometryResult').textContent=e.message}
}
function mapGeometry(){
 try{
  let m=mappingInput(),stats=gridStats(m)
  if(stats.duplicates||stats.xx.length<2||stats.yy.length<2||stats.cells>4*D.count)throw Error('This mapping does not form a unique, sufficiently populated 3D grid.')
  if(D.su&&!$('stacked').checked)throw Error('Confirm SU stacked geometry and verify the selected bytes first.')
  if(D.gatherOnly)throw Error('Reopen without Shot gathers only to apply a grid.')
  if(D.bin&&new DataView(D.bin).getInt16(28,D.little)===5&&!$('stacked').checked)throw Error('Verify stacked geometry before overriding shot sorting.')
  if(timingIssue||D.variable)throw Error('Uniform timing and length are required for a 3D grid.')
  if(D.region)throw Error('Choose the mapping when indexing the original file.')
  // A different set of neighboring bins invalidates spatial attributes.
  stopProcessor()
  if(backup&&spatialResult)clearProcess()
  D.mapping=m;D.gridConfirmed=$('stacked').checked;closeLab();loadData(D,true)
  if(!volume)say('Mapping set • check survey warnings or index the entire file')
 }catch(e){warn(e.message)}
}
function decodeJob(){
 const helpers=[rmsGridTracker,semblanceBins,windowAttribute,receiverXY,receiverLineOK,receiverSummary,makeFoldGrid,addFold,packFold,acquisitionVector].map(fn=>fn.toString()).join('\n')
 let url=URL.createObjectURL(new Blob([helpers,'\n',$('worker').textContent],{type:'text/javascript'}))
 let job=new Worker(url);URL.revokeObjectURL(url);return job
}
// A bounded sequential pass reads headers, retaining only line numbers and file positions.
function scanSource({data:o}){
 try{
  let {source,start,stride,n,total,little,mapping}=o
  let ys=new Int32Array(total),xs=new Int32Array(total),step=Math.max(1,Math.floor(8388608/stride))
  let reader=new FileReaderSync(),timing
  for(let first=0;first<total;first+=step){
   let last=Math.min(total,first+step)
   let h=new DataView(reader.readAsArrayBuffer(source.slice(start+first*stride,start+(last-1)*stride+240)))
   for(let j=first;j<last;j++){
    let p=(j-first)*stride,len=h.getUint16(p+114,little)
    if(!o.fixed&&len&&len!=n&&n<=65535)throw Error('Trace length mismatch at '+(j+1))
    let t=h.getUint16(p+116,little)+','+h.getInt16(p+108,little)+','+h.getInt16(p+214,little)
    if(j&&timing!=t)throw Error('Mixed timing at trace '+(j+1))
    timing=t
    ys[j]=h.getInt32(p+mapping[0]-1,little);xs[j]=h.getInt32(p+mapping[1]-1,little)
   }
   postMessage({progress:Math.floor(last*99/total)})
  }
  let X=[...new Set(xs)].sort((a,b)=>a-b),Y=[...new Set(ys)].sort((a,b)=>a-b)
  if(X.length<2||Y.length<2||X.length*Y.length>4*total||X.length*Y.length<total)throw Error('Geometry is sparse, repeated or not 3D')
  let mx=new Map(X.map((v,i)=>[v,i])),my=new Map(Y.map((v,i)=>[v,i])),grid=new Int32Array(X.length*Y.length).fill(-1)
  for(let j=0;j<total;j++){
   let k=my.get(ys[j])*X.length+mx.get(xs[j])
   if(grid[k]!=-1)throw Error('Duplicate bin at trace '+(j+1))
   grid[k]=j
  }
  postMessage({X,Y,grid},[grid.buffer])
 }catch(e){postMessage({error:e.message})}
}
// A read only owns the dialog that started it. Ignore queued messages after
// cancellation, a source change or reopening Survey scan.
function surveyJob(job,phase,complete){
 scanJob?.terminate()
 scanJob=job
 const original=D,host=$('indexTools')
 const controls=[...lab.querySelectorAll('button:enabled:not(.close),input:enabled,select:enabled')]
 controls.forEach(el=>el.disabled=true)
 const box=document.createElement('div')
 box.innerHTML='<div class=row><progress id=regionBar max=100></progress><button id=cancelRegion>Cancel</button></div><output id=regionState role=status></output>'
 host.append(box)
 const state=$('regionState'),bar=$('regionBar')
 state.textContent=phase
 warn('')
 $('cancelRegion').focus()
 function current(){return scanJob===job&&lab.open&&box.isConnected&&original===D}
 function stop(){
  job.terminate()
  lab.removeEventListener('close',closed)
  if(scanJob===job)scanJob=null
  controls.forEach(el=>el.disabled=false)
  box.remove()
 }
 function closed(){if(!current())stop()}
 function fail(message){
  const active=current()
  stop()
  if(active)warn(message)
 }
 lab.addEventListener('close',closed)
 $('cancelRegion').onclick=()=>fail('Cancelled. Current data and selection unchanged.')
 job.onerror=e=>fail(e.message||'Survey read failed')
 job.onmessage=({data})=>{
  if(!current())return stop()
  if(data.error)return fail(data.error)
  if('progress' in data){
   bar.value=data.progress
   state.textContent=(phase==='Indexing headers'?'Indexing headers':'Reading region')+' · '+data.progress+'%'
   return
  }
  stop()
  complete(data)
 }
}
function indexSource(){
 try{
  if(D.region)return regionControls()
  if(!D.shape&&!$('stacked').checked)throw Error('Verify stacked data before indexing.')
  let {source,start,stride,n,total,little,shape,capacity,su}=D,mapping=mappingInput()
  if(!source||source.size!==start+stride*total||!stride)throw Error('Reopen a fixed-length original')
  if(total>3000000)throw Error('Index supports up to 3 million traces. Use the 2D windows for this file.')
  let descriptor={fixed:D.fixed,source,start,stride,n,total,little,shape,mapping,capacity,su}
  if(shape){
   if(shape[0]<2||shape[1]<2||Math.max(...shape.slice(0,2))>300000)throw Error('Choose a 3D grid with at most 300,000 positions per axis')
   const axes=D.options?.axes
   const labels=(size,[origin,step]=[0,1])=>Array.from({length:size},(_,i)=>origin+i*step)
   fileIndex={...descriptor,X:labels(shape[1],axes?.crossline),Y:labels(shape[0],axes?.inline)}
   return regionControls()
  }
  let url=URL.createObjectURL(new Blob(['onmessage='+scanSource.toString()]))
  const job=new Worker(url);URL.revokeObjectURL(url)
  surveyJob(job,'Indexing headers',data=>{
   fileIndex={...descriptor,...data};regionControls()
  })
  job.postMessage(descriptor)
 }catch(e){warn(e.message)}
}
function validExtent(e){
 return Array.isArray(e)&&e.length===7&&e.every(Number.isFinite)&&
  e.slice(4).every(n=>Number.isSafeInteger(n)&&n>0)
}
function extentLabel([a,b,c,d]){
 return 'IL '+a+' → '+b+'   ·   XL '+c+' → '+d
}
function savedRegionChoices(estimate){
 const {X,Y,source,capacity}=fileIndex
 const picker=$('savedRegion'),fields=['iy0','iy1','ix0','ix1']
 for(let i=1;i<=3;i++){
  let v
  try{v=JSON.parse(localStorage.getItem('seis3d.view.v1.'+i))}catch{continue}
  if(v?.name!==D.name||!validExtent(v?.extent))continue
  const [a,b,c,d,rows,cols,bytes]=v.extent
  if(rows!==Y.length||cols!==X.length||bytes!==source.size)continue
  const y=Y.indexOf(a),x=X.indexOf(c),ny=Y.indexOf(b)-y+1,nx=X.indexOf(d)-x+1
  if(y<0||x<0||ny<2||nx<2||ny*nx>capacity)continue
  const option=new Option('View '+i+'   ·   '+extentLabel(v.extent),String(i))
  option.bounds=v.extent.slice(0,4)
  picker.add(option)
 }
 if(picker.length===1)return
 $('regionRecall').hidden=false
 picker.onchange=()=>{
  const bounds=picker.selectedOptions[0]?.bounds
  if(!bounds)return
  fields.forEach((id,j)=>$(id).value=bounds[j])
  estimate()
 }
}
function regionBounds(){
 const {X,Y}=fileIndex
 const ix=(axis,id)=>axis.indexOf($(id).valueAsNumber)
 return {x0:ix(X,'ix0'),x1:ix(X,'ix1'),y0:ix(Y,'iy0'),y1:ix(Y,'iy1')}
}
function regionControls(){
 if(D.region)$('indexBtn').hidden=true
 const {X,Y,capacity}=fileIndex
 let nx=Math.min(X.length,Math.floor(Math.sqrt(capacity))),ny=Math.min(Y.length,Math.floor(capacity/nx))
 $('indexProgress').innerHTML=`<p>Grid ${Y.length} × ${X.length} · limit ${capacity.toLocaleString()} traces per region</p>
 <div id=regionRecall hidden>
 <label for=savedRegion>Saved bounds</label>
 <select id=savedRegion style="width:100%"><option value="">Copy bounds from a saved view…</option></select>
 <small>Check the limits before opening. Only Restore verifies the loaded data.</small>
 </div>
 <div id=regionAxes>
 <small>Grid axis</small><small>First in file order</small><small>Last in file order</small>
 <span>Inline</span><input id=iy0 type=number step=any value="${Y[0]}"><input id=iy1 type=number step=any value="${Y[ny-1]}">
 <span>Crossline</span><input id=ix0 type=number step=any value="${X[0]}"><input id=ix1 type=number step=any value="${X[nx-1]}">
 </div>
 <p id=regionSize role=status></p>
 <button class=primary id=loadRegion onclick="readRegion()">Open full-resolution region</button> <button onclick="returnSource()">First window</button>`
 function estimate(){
  const {x0,x1,y0,y1}=regionBounds()
  const rows=y1-y0+1,cols=x1-x0+1
  const count=rows*cols
  $('regionSize').textContent=rows<2||cols<2||y0<0||x0<0?
   'Choose existing bounds in storage order.':
   rows+' IL × '+cols+' XL · '+count.toLocaleString()+' traces · '+
   (count*fileIndex.stride/1048576).toFixed(1)+' MiB of records'+(count>capacity?' · exceeds limit':'')
 }
 for(const id of ['iy0','iy1','ix0','ix1']){
  $(id).setAttribute('aria-label',(id[1]==='y'?'Inline':'Crossline')+(id[2]==='0'?' start':' end'))
 }
 savedRegionChoices(estimate)
 $('indexProgress').oninput=e=>{
  if(e.target.id!=='savedRegion')$('savedRegion').value=''
  estimate()
 }
 estimate()
}
function returnSource(){
 const {source,shape,mapping}=fileIndex
 const options=shape?D.options:{...D.options,mapping,mode:2}
 protectPicks('First window of '+source.name,()=>{
  closeLab();openFile(source,0,false,options)
 })
}
function readRegion(){
 try{
  const {source,start,stride,shape,X,Y,grid,capacity,mapping}=fileIndex
  if(!D.shape&&(mappingInput().some((v,i)=>v!==mapping[i])||!$('stacked').checked))throw Error('Confirm the indexed mapping or rescan the original')
  const {x0,x1,y0,y1}=regionBounds()
  if(x0<0||y0<0||x1<=x0||y1<=y0)throw Error('Choose two or more existing positions per axis in the displayed storage order')
  let cols=x1-x0+1,rows=y1-y0+1
  if(cols*rows>capacity)throw Error('Select fewer than '+(capacity+1)+' bins')
  const ids=new Int32Array(rows*cols)
  for(let row=0;row<rows;row++){
   const first=(row+y0)*X.length+x0
   if(shape)for(let x=0;x<cols;x++)ids[row*cols+x]=first+x
   else ids.set(grid.subarray(first,first+cols),row*cols)
  }
  const gap=ids.indexOf(-1)
  if(gap>=0)throw Error('Missing bin at IL '+Y[y0+Math.floor(gap/cols)]+' XL '+X[x0+gap%cols]+'. Choose a complete rectangle.')
  const destination='IL '+Y[y0]+'–'+Y[y1]+' · XL '+X[x0]+'–'+X[x1]
  protectPicks(destination,prompted=>{
   if(prompted){
    surveyPanel()
    const bounds=[Y[y0],Y[y1],X[x0],X[x1]]
    ;['iy0','iy1','ix0','ix1'].forEach((id,i)=>$(id).value=bounds[i])
    $('iy0').dispatchEvent(new Event('input',{bubbles:true}))
   }
   const job=decodeJob()
   surveyJob(job,'Ordering '+ids.length.toLocaleString()+' source records',d=>{
    d.gridConfirmed=true;d.mapping=mapping
    d.region=destination
    d.extent=[Y[y0],Y[y1],X[x0],X[x1],Y.length,X.length,source.size]
    fileIndex.current=d
    if(shape)d.cropAxis={x:X.slice(x0,x1+1),y:Y.slice(y0,y1+1)}
    closeLab();loadData(d)
   })
   job.postMessage({f:source,overlay:true,options:D.options,
    region:{rows,cols,ids,total:fileIndex.total,start,stride}},[ids.buffer])
  })
 }catch(e){warn(e.message)}
}
function showRegion(){
 const status=$('status')
 if(status.textContent)status.append(document.createElement('br'))
 status.append('Region · '+D.region+' · local trace numbers')
 const origin=gatherOrigins.get(D)
 if(origin){
  const b=document.createElement('button')
  b.id='returnWindow';b.textContent='Return to source window'
  b.onclick=()=>openFile(origin.source,origin.offset,false,origin.options)
  $('status').append(b)
 }
 if(fileIndex){let b=document.createElement('button');b.textContent='Change region';b.onclick=surveyPanel;$('status').append(b)}
}
lab.addEventListener('close',()=>{if(!lab.open){scanJob?.terminate();compareJob?.terminate()}})
// File comparison is display-only. Exports and processing always operate on A.
function comparePanel(){
 panel('Compare surveys',`<p>A · ${escapeText(D.name)}<br>B · ${reference?escapeText(reference.name):'Choose SEG-Y, SU, NPY, ZGY, RSF or Parquet'}</p>
 <p>Stacked volumes align by inline and crossline. A 3D array follows ascending inline, crossline and sample. For a 2D array or gather verify identical trace order. Match the sample domain, registration, units and polarity.</p>
 <input type=file id=refFile accept=".npy,.sgy,.segy,.su,.zgy,.rsf,.parquet">
 <div class=row><label><input id=confirmAlignment type=checkbox> I verified registration and units</label><button class=primary id=loadReference onclick="readReference()">Load B</button></div>
 <div id=statsB></div>`)
 if(reference)comparisonReport()
}
function readReference(){
 let f=$('refFile').files[0]
 if(!f||!$('confirmAlignment').checked)return warn('Choose a reference and confirm its registration.')
 if(D.variable||timingIssue||D.preview)return warn('A must have uniform timing and trace length.')
 if(/\.(zgy|rsf|parquet)$/i.test(f.name)){closeLab();return readSurvey(f,null,null,'reference')}
 compareJob?.terminate()
 let job=compareJob=decodeJob();$('loadReference').disabled=true
 job.onerror=e=>{warn(e.message);$('loadReference').disabled=false}
 job.onmessage=({data:d})=>{
  if('progress'in d)return warn('Reading B · '+d.progress+'%')
  job.terminate();$('loadReference').disabled=false
  try{
   if(d.error)throw Error(d.error)
   reference=registerReference(d);warn('');comparisonReport();refreshComparison()
  }catch(e){warn(e.message)}
 }
 const options={}
 if(/\.su$/i.test(f.name)&&$('suOrder').value)options.little=$('suOrder').value==='le'
 job.postMessage({f,overlay:true,options})
}
function registerReference(d){
 if(D.depthStep&&(d.dt||!d.shape)||d.depthStep&&(D.dt||!D.shape))throw Error('Depth and time domains differ')
 if(D.format==='ZGY'&&d.format==='ZGY'){
  const a=JSON.parse(D.text),b=JSON.parse(d.text)
  if(a.vertical!==b.vertical||a.horizontalToSI!==b.horizontalToSI||JSON.stringify(a.controlPoints)!==JSON.stringify(b.controlPoints))
   throw Error('ZGY control points or units differ. Verify spatial registration before comparison.')
 }
 if(d.variable||d.count!==D.count||d.n!==D.n)throw Error('Trace or sample count differs. Crop to matching extents first.')
 if(d.format){
  if(d.dt&&D.dt&&(Math.abs(d.dt-D.dt)>1e-6||Math.abs((d.startMs||0)-originTime)>1e-6))throw Error('Time axes differ')
  if(d.depthStep&&D.dt||D.depthStep&&d.dt)throw Error('Depth and time domains differ')
  if(d.depthStep&&D.depthStep&&(Math.abs(d.depthStep-D.depthStep)>1e-6||Math.abs(d.depthOrigin-D.depthOrigin)>1e-6))throw Error('Depth axes differ')
  if(d.format==='ZGY'||d.bins){
   const keyed=new Map(),indices=new Int32Array(D.count)
   for(let j=0;j<d.count;j++){
    const pair=d.bins?d.bins[j]:[d.cropAxis.y[Math.floor(j/d.shape[1])],d.cropAxis.x[j%d.shape[1]]]
    const key=pair.join(',')
    if(volume&&keyed.has(key))throw Error('Duplicate reference bin '+key)
    if(!volume&&key!==binKey(j))throw Error('Trace bins differ at trace '+(j+1))
    keyed.set(key,j)
   }
   for(let j=0;j<D.count;j++){
    const k=volume?keyed.get(binKey(j)):j
    if(k===undefined)throw Error('Missing bin '+binKey(j))
    indices[j]=k
   }
   return {name:d.name,data:d.values,indices}
  }
 }
 let b=new DataView(d.headers.buffer),keys=new Map()
 let get=(j,p)=>b.getInt32(j*240+p-1,d.little)
 const ib=fields[20][1],xb=fields[21][1]
 if(!d.shape){
  if(volume&&d.su&&!D.mapping)throw Error('Verify an explicit SU mapping on A before aligning a stacked SU reference.')
  if(volume&&d.bin&&new DataView(d.bin).getInt16(28,d.little)==5)throw Error('A shot gather cannot be registered as a stacked volume.')
  for(let j=0;j<d.count;j++){
   let dt=b.getUint16(j*240+116,d.little)/1000||d.dt
   if(d.binaryDt&&Math.abs(dt-d.binaryDt)>1e-9)throw Error('Binary and trace intervals disagree on B trace '+(j+1))
   let delay=b.getInt16(j*240+108,d.little)*(d.su||!d.rev?1:scalar(b.getInt16(j*240+214,d.little)))
   if(D.dt&&(dt!==D.dt||delay!==originTime))throw Error('Sample interval or start time differs on B trace '+(j+1))
   if(volume){
    let k=get(j,ib)+','+get(j,xb)
    if(keys.has(k))throw Error('Repeated reference bin '+k)
    keys.set(k,j)
   }else if(!D.shape&&(get(j,9)!==val(j,1)||get(j,13)!==val(j,2)||get(j,5)!==val(j,5)))throw Error('Shot, channel or offset mismatch on B trace '+(j+1))
  }
 }
 if(d.shape?.length===3&&(!volume||d.shape[0]!==Y.length||d.shape[1]!==X.length||G.length!==D.count))throw Error('NPY volume axes must match a complete 3D survey.')
 let indices=new Int32Array(D.count)
 if(d.shape?.length===3)G.forEach((j,i)=>indices[j]=i)
 else for(let j=0;j<D.count;j++){
  let index=volume&&!d.shape?keys.get(binKey(j)):j
  if(index===undefined)throw Error('B lacks bin '+binKey(j))
  indices[j]=index
 }
 return {name:d.name,data:d.values,indices}
}
const refValue=(j,z)=>reference.data[reference.indices[j]*D.n+z]
function viewValue(j,z,x,m){
 let a=amp(j,z)
 if(!reference||comparison==='a'||j<0)return a
 let b=refValue(j,z)
 switch(comparison){
  case 'b':return b
  case 'diff':return a-b
  case 'blend':return a+(b-a)*mixFactor
  case 'wipe':return (x+.5)/m<mixFactor?a:b
 }
}
function readValues(j,z){
 let v=amp(j,z)
 if(!reference)return (semblanceResults.has(processed)?sampleQuantity():'Amp')+' '+numberText(v)
 let r=refValue(j,z)
 return 'A '+numberText(v)+' · B '+numberText(r)+' · Δ '+numberText(v-r)
}
function refreshComparison(){
 $('comparison').hidden=!reference
 if(!reference)return
 $('refName').textContent=reference.name
 $('compareMode').value=comparison
 $('split').hidden=!['wipe','blend'].includes(comparison)
 $('compareLabel').textContent=tab==1?'Section display only · exports use A':'Choose a mode to open Section'
}
function setComparison(mode){
 comparison=mode
 if(tab!==1)switchTab(1)
 refreshComparison();paint()
}
function detachReference(redraw=true){reference=null;comparison='a';refreshComparison();if(redraw)paint()}
function drawDivider(a,b,w,h){
 if(!reference||comparison==='a')return
 if(comparison==='wipe'){
  const x=a+w*mixFactor
  line([x,b],[x,b+h],'#00e7c5')
  label('A',x-14,40,'#52e2cc');label('B',x+8,40,'#52e2cc')
 }
 label($('compareMode').selectedOptions[0].text,W-16,22,'#ffc260','right')
}
function comparisonReport(){
 $('statsB').innerHTML=`<h3>Selection · ${pool.length} traces</h3><div class=row>${input('cmpStart','Sample',0,1)} ${input('cmpEnd','through',D.n-1,1)}<button onclick="score()">Recalculate</button></div><div id=scores></div>
 <div class=row><button class=primary onclick="closeLab();setComparison('wipe')">Swipe</button><button onclick="closeLab();setComparison('diff')">A − B</button><button onclick="closeLab();setComparison('blend')">Blend</button><button onclick="score(true)">Metrics CSV</button></div>
 <p>Metrics compare A as currently processed with B over finite pairs. SNR uses A as the signal and A − B as noise. No amplitude balancing or interpolation.</p>`
 score()
}
function score(save=false){
 let start=num('cmpStart'),end=num('cmpEnd')
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>=D.n||end<start)return warn('Check the sample bounds.')
 let count=0,sq=0,energy=0,meanA=0,meanB=0,cross=0,va=0,vb=0,max=0
 for(let j of pool)for(let z=start;z<=end;z++){
  let a=amp(j,z),b=refValue(j,z)
  if(!Number.isFinite(a)||!Number.isFinite(b))continue
  count++;let da=a-meanA,db=b-meanB
  meanA+=da/count;meanB+=db/count
  cross+=da*(b-meanB);va+=da*(a-meanA);vb+=db*(b-meanB)
  sq+=(a-b)**2;energy+=a*a;max=Math.max(max,Math.abs(a-b))
 }
 if(!count)return warn('No finite pairs')
 let mse=sq/count,rows=[['RMSE',numberText(Math.sqrt(mse))],['Correlation',numberText(cross/Math.sqrt(va*vb))],['SNR · dB',!sq&&energy?'∞':numberText(10*Math.log10(energy/sq))],['MSE',numberText(mse)],['Max |Δ|',numberText(max)],['Finite pairs',count]]
 $('scores').innerHTML=cards(rows)
 if(save)download(new Blob(['Metric,Value\n'+[...rows,['First sample',start],['Last sample',end],['Selected traces',pool.length]].map(r=>r.join(',')).join('\n')]),'comparison.csv')
}
function axesPanel(){
 panel('Section display',`<p>A constant velocity converts two-way travel time to approximate depth in vertical sections. Traces, picks and exports keep their source sample positions.</p>
 <h3>Vertical coordinates and wiggles</h3><div class=fields>${input('vDepth','Velocity (m/s)',depthVelocity)} ${input('wigSpace','Spacing (px)',wiggleSpace)} ${input('wigGain','Swing (×)',wiggleGain)}</div>
 <small>Set velocity to zero to display travel time.</small>
 <div class=row><button class=primary onclick="saveDisplay()">Apply</button><button onclick="wiggleSpace=12;wiggleGain=1;depthVelocity=0;syncAppearance();rememberAppearance();closeLab();paint()">Defaults</button></div>
 <div class=row><button onclick="imagePanel()">Export display as PNG…</button></div>`)
}
function saveDisplay(){
 let v=num('vDepth'),g=num('wigGain'),s=num('wigSpace')
 if(v&&(!D.dt||timingIssue))return warn('Depth requires known uniform timing')
 if(v<0||s<1||s>200||g<=0||g>50)return warn('Choose nonnegative velocity, 1–200 px spacing and swing above 0 through 50.')
 depthVelocity=v;wiggleGain=g;wiggleSpace=s;syncAppearance();rememberAppearance();closeLab();if(tab!==1)switchTab(1);else paint()
}
function verticalTitle(){return depthVelocity?'Depth ≈ m':zlabel()}
function verticalValue(k){return +(((D.depthOrigin??originTime)+k*(D.depthStep||D.dt||1))*(depthVelocity?depthVelocity/2000:1)).toFixed(4)}
function imagePlan(scale,keyed){
 const width=scale?W*scale:cv.width,body=scale?L*scale:cv.height
 const height=body+(keyed?Math.ceil(78*width/W):0)
 const pixels=width*height
 const error=!width||!body?'Enlarge the viewport.':
  keyed&&W<320?'A color key needs at least 320 pixels of viewport width.':
  pixels>32000000?'Above 32 MP. Choose a lower resolution or reduce the viewport.':''
 return {width,height,body,pixels,error}
}
function imagePanel(){
 if(tab===2||tab===3)return warn('Choose a graphical view first')
 panel('Export display as PNG',`<div id=imageDesk>
 <section><h3>Viewport preview</h3><div id=previewMat><canvas id=imagePreview aria-label="Approximate PNG layout"></canvas></div>
 <small>Preview uses screen detail. Redrawing scales text and lines within the source sampling limits.</small></section>
 <section><h3>Output</h3>
 <label>Resolution ${choice('imageScale',['Current pixels','1× redraw','2× redraw','3× redraw','4× redraw'])}</label>
 <label class=row><input type=checkbox id=imageKey> Include attribute color key</label>
 <small id=imageHint></small>
 <h3>Image size</h3>
 <dl aria-live=polite><dt>Pixels</dt><dd id=imageSize></dd><dt>Area</dt><dd id=imageArea></dd><dt>RGBA buffer</dt><dd id=imageBuffer></dd></dl>
 <small>One uncompressed buffer. Rendering and encoding need additional memory.</small></section></div>
 <div class=actions><button class=push onclick="closeLab()">Cancel</button><button class=primary id=writeImage>Save PNG</button></div>`)
 $('imageScale').onchange=$('imageKey').onchange=previewImage
 $('writeImage').onclick=()=>saveImage(num('imageScale'),$('imageKey').checked)
 previewImage()
}
function previewImage(){
 const display=structuralDisplay(),key=$('imageKey')
 key.disabled=!display
 if(!display)key.checked=false
 $('imageHint').textContent=display?sampleQuantity()+' · '+display.mode+' scale'+
  (display.unit==='samples/bin'?' · ±'+display.range[1]:''):'Available for layer B structure, slope, phase and frequency in density and slice views.'
 const {width,height,body,pixels,error}=imagePlan(num('imageScale'),key.checked)
 $('imageSize').textContent=width+' × '+height
 $('imageArea').textContent=(pixels/1e6).toFixed(2)+' MP'
 $('imageBuffer').textContent=(pixels/262144).toFixed(1)+' MiB'
 $('writeImage').disabled=!!error
 warn(error)
 if(!width||!height)return
 // Bound the preview independently of output resolution.
 const canvas=$('imagePreview'),factor=Math.min(1024/width,720/height)
 canvas.width=Math.max(1,Math.round(width*factor))
 canvas.height=Math.max(1,Math.round(height*factor))
 const ctx=canvas.getContext('2d')
 ctx.drawImage(cv,0,0,canvas.width,Math.round(body*factor))
 if(key.checked&&W>=320){
  ctx.translate(0,Math.round(body*factor))
  ctx.scale(canvas.width/W,canvas.width/W)
  drawResultKey(ctx,W,resultMethods.get(processed),display)
 }
}
function saveImage(scale=0,keyed=false){
 if(tab===2||tab===3)return warn('Choose a graphical view first')
 const plan=imagePlan(scale,keyed)
 if(plan.error)return warn(plan.error)
 if(keyed&&!structuralDisplay())return warn('Select a structural density or slice view.')
 try{
  if(scale){exportScale=scale;paint()}
  if(cv.width!==plan.width||cv.height!==plan.body)return warn('Viewport changed. Check the dimensions again.')
  if(keyed)saveKeyedResult(resultMethods.get(processed),structuralDisplay())
  else cv.toBlob(blob=>blob?download(blob,'Seis3D.png'):say('Image too large'))
  if(lab.open)closeLab()
 }finally{
  if(scale){exportScale=0;paint()}
 }
}
// Manual seeds, event snapping and bounded, non-extrapolating interpolation.
function currentHorizonValue(j){
 let z=picks[j]
 return z===undefined?NaN:(D.dt?originTime+z*D.dt:z)
}
function horizonBackup(){
 panel('Horizon backup',`<div id=layerBackup>
 <div class=scopeLine><strong>${escapeText(D.name)}</strong> · ${escapeText(D.region||D.count.toLocaleString()+' traces')}</div>
 <h3 id=backupTitle>Current interpretation</h3>
 <div id=backupLayers></div>
 <p id=backupState role=status>Includes hidden layers, colors, picks and the active layer. Keep the original survey and reopen the same region to restore.</p>
 <small>Local JSON · 8 MiB maximum · 250,000 picks. Contains survey and horizon names. Excludes seismic samples, processing and undo history.</small>
 <input hidden type=file id=backupInput accept=".json">
 <div class=actions><button id=writeBackup>Save backup…</button><button id=readBackup>Review file…</button>
 <button hidden class=primary id=applyBackup>Replace layers</button><button class=push id=leaveBackup>Back to horizons</button></div>
 </div>`)
 const host=$('layerBackup'),survey=D,status=$('backupState'),input=$('backupInput')
 const write=$('writeBackup'),read=$('readBackup'),apply=$('applyBackup')
 const schema='seis3d.horizons.v1',limit=8*1024*1024
 const current=()=>lab.open&&host.isConnected&&survey===D
 function list(layers,index){
  $('backupLayers').innerHTML=layers.map((h,i)=>{
   const count=Object.keys(h.values).length
   return `<div>
   <i class=swatch style="background:${h.color}"></i><strong>${escapeText(h.name)}</strong>
   <span>${i===index?'Active':''}</span><span>${h.visible?'Visible':'Hidden'}</span>
   <b>${count.toLocaleString()} ${count===1?"pick":"picks"}</b></div>`
  }).join('')
 }
 list(horizons,active)
 $('leaveBackup').onclick=horizonPanel
 write.onclick=()=>transfer()
 read.onclick=()=>input.click()
 input.onchange=()=>{if(input.files[0])transfer(input.files[0])}
 async function transfer(file){
  write.disabled=read.disabled=true
  input.value=''
  warn('')
  status.textContent='Checking layers and loaded survey records…'
  try{
   if(!globalThis.crypto?.subtle||D.preview)throw Error('Use a secure connection and finish loading the survey.')
   if(file&&file.size>limit)throw Error('Backup exceeds 8 MiB.')
   let total=0
   const data=file?JSON.parse(await file.text()):{
    schema,name:D.name,region:D.region||null,active,
    layers:horizons.map(({name,color,visible,values})=>{
     const points=[]
     values.forEach((z,j)=>{
      if(++total>250000)throw Error('Backup exceeds 250,000 picks.')
      points.push(j,z)
     })
     return {name,color,visible,points}
    })
   }
   if(!current())return
   if(data?.schema!==schema||!Array.isArray(data.layers)||!data.layers.length||data.layers.length>12||
      !Number.isInteger(data.active)||data.active<0||data.active>=data.layers.length)
    throw Error('Invalid Seis3D horizon backup.')
   if(data.name!==D.name||data.region!==(D.region||null))throw Error('Survey or region mismatch. Reopen the original selection.')
   const names=new Set()
   total=0
   const layers=data.layers.map(({name,color,visible,points})=>{
    if(typeof name!=='string'||!validLayerName(name)||names.has(name)||typeof color!=='string'||
       !/^#[0-9a-f]{6}$/i.test(color)||typeof visible!=='boolean'||!Array.isArray(points)||points.length%2)
     throw Error('Invalid horizon layer.')
    names.add(name)
    total+=points.length/2
    if(total>250000)throw Error('Backup exceeds 250,000 picks.')
    const values=[]
    for(let i=0;i<points.length;i+=2){
     const j=points[i],z=points[i+1]
     if(!Number.isInteger(j)||j<0||j>=D.count||(i&&j<=points[i-2])||!Number.isInteger(z)||z<0||z>=D.n)
      throw Error('Invalid or repeated pick in '+name+'.')
     values[j]=z
    }
    return {name,color,visible,values}
   })
   const fingerprint=await viewFingerprint({schema,active:data.active,layers:data.layers})
   if(!current())return
   if(!file){
    const blob=new Blob([JSON.stringify({...data,fingerprint})],{type:'application/json'})
    if(blob.size>limit)throw Error('Backup exceeds 8 MiB.')
    download(blob,'horizons.json')
    status.textContent='Download requested. Check horizons.json before leaving this survey.'
    return
   }
   if(data.fingerprint!==fingerprint)throw Error('Survey or backup mismatch. Check the loaded data and original file.')
   list(layers,data.active)
   $('backupTitle').textContent='Verified backup · '+total.toLocaleString()+(total===1?' pick':' picks')
   write.hidden=read.hidden=true
   apply.hidden=false
   const choose=document.createElement('button')
   choose.textContent='Choose layers…'
   choose.id='chooseLayers'
   apply.before(choose)
   apply.classList.remove('primary')
   choose.className='primary'
   apply.textContent='Replace all layers'
   status.textContent='Choose layers to add to your interpretation. Replacing all layers clears existing picks and undo history.'
   choose.onclick=()=>{
    apply.hidden=true
    choose.textContent='Add selected'
    const rows=$('backupLayers')
    rows.classList.add('selectLayers')
    const taken=name=>horizons.some(h=>h.name.toLowerCase()===name.toLowerCase())
    const boxes=layers.map((h,i)=>{
     const box=document.createElement('input')
     box.type='checkbox'
     box.setAttribute('aria-label','Add '+h.name)
     box.disabled=taken(h.name)
     const row=rows.children[i]
     row.prepend(box)
     row.querySelector('span').textContent=box.disabled?'In use':''
     box.onchange=update
     return box
    })
    const selected=()=>layers.filter((_,i)=>boxes[i].checked)
    function update(){
     const items=selected(),room=12-horizons.length
     const conflict=items.some(h=>taken(h.name))||new Set(items.map(h=>h.name.toLowerCase())).size!==items.length
     const count=[...horizons,...items].reduce((n,h)=>n+Object.keys(h.values).length,0)
     choose.disabled=!items.length||conflict||items.length>room||count>250000
     status.textContent=items.length+' selected · '+room+(room===1?' slot available. ':' slots available. ')+(
      conflict?'Select unique names.':items.length>room?'Exceeds the 12-layer limit.':
      count>250000?'Combined picks exceed the backup limit of 250,000.':
      'Names in use are locked. Current layers and pick undo history stay intact.')
    }
    choose.onclick=()=>{
     if(!current())return
     update()
     if(choose.disabled)return
     horizons.push(...selected())
     paint();horizonPanel()
    }
    update()
    const first=boxes.find(box=>!box.disabled)
    ;(first||$('leaveBackup')).focus()
   }
   apply.onclick=()=>{
    if(!current())return
    horizons=layers;active=data.active;picks=horizons[active].values;historyOps=[]
    paint();horizonPanel()
   }
  }catch(e){
   if(current())status.textContent=(e instanceof SyntaxError?'Invalid JSON.':e.message)+' Current layers unchanged.'
  }finally{write.disabled=read.disabled=false}
 }
}
function validLayerName(name){
 return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,47}$/u.test(name)
}
function horizonPanel(){
 horizons[active].values=picks
 panel('Horizon manager',`<p>Shift-click on a vertical section to pick, or enable Pick. Click an existing sample again to remove it. Visible layers appear in sections and as projected guides on intersecting slices.</p>
 ${horizons.map((h,i)=>'<div class="row strip"><input aria-label="Show horizon '+(i+1)+'" type=checkbox '+(h.visible?'checked':'')+' onchange="horizons['+i+'].visible=this.checked;paint()"><i class=swatch style="background:'+h.color+'"></i><span>'+escapeText(h.name)+'</span><small>'+Object.keys(h.values).length+' picks</small><button class="push '+(active===i?'primary':'')+'" onclick="activateHorizon('+i+');horizonPanel()">'+(active===i?'Active':'Select')+'</button></div>').join('')}
 <div class=row><input type=text id=hName maxlength=48 placeholder="Horizon name"><button onclick="nameHorizon(true)">Add</button><button onclick="nameHorizon(false)">Rename active</button></div>
 <h3>Event tracking</h3><div class=fields><label>Snap ${choice('snapMode',['Off','Peak','Trough','Largest |amplitude|'],snap)}</label> ${input('snapGate','± samples',snapGate,1)}</div><div class=row><button onclick="startPicking()">Pick in section</button></div>
 <div class=row><button onclick="fillHorizon()">Fill between picks</button><button onclick="undoPicks()">Undo</button><button onclick="clearCurrent();horizonPanel()">Clear active</button><button onclick="horizonMap()">Map active</button></div>
 <p>Fill follows linear interpolation along the displayed trace order with optional event snap. Only bounded gaps are filled. Map units are ${D.dt?'ms':'sample index'}.</p>
 <h3>Exchange</h3><div class=row><button id=backupHorizon onclick="horizonBackup()">Horizon backup…</button><button onclick="horizonCSV()">Export all CSV</button><label>Import CSV <input type=file accept=".csv" id=hFile onchange="importPicks(this.files[0])"></label></div>
 <small>Save before opening another survey or changing regions. CSV uses one-based trace numbers and zero-based samples. Verify that source and target match.</small>`)
}
function activateHorizon(i){
 horizons[active].values=picks;active=i;picks=horizons[i].values;paint()
}
function nameHorizon(add){
 let name=$('hName').value.trim()||('Horizon '+(horizons.length+1))
 if(!validLayerName(name)||horizons.some(h=>h.name===name))return warn('Choose a unique name starting with a letter or number. Use spaces, dots, dashes or underscores.')
 if(add){
  if(horizons.length>=12)return warn('Up to 12 horizons per survey')
  horizons.push({name,color:colorSet[horizons.length%colorSet.length],visible:true,values:[]});activateHorizon(horizons.length-1)
 }else horizons[active].name=name
 horizonPanel()
}
function rememberPicks(){
 historyOps.push([active,picks.slice()]);if(historyOps.length>8)historyOps.shift()
}
function undoPicks(){
 let item=historyOps.pop();if(!item)return warn('No pick edits to undo')
 activateHorizon(item[0]);picks=horizons[active].values=item[1];paint();if(lab.open)horizonPanel()
}
function clearCurrent(){rememberPicks();picks=horizons[active].values=[];paint()}
function snapSettings(){
 let gate=num('snapGate')
 if(!Number.isInteger(gate)||gate<0||gate>100)return warn('Use 0–100 samples')
 snap=num('snapMode');snapGate=gate;return true
}
function startPicking(){
 if(!snapSettings())return
 closeLab();pencil=true;horizons[active].visible=true
 if(sectionType===4)sectionType=0
 switchTab(1);say('Picking '+horizons[active].name+' · Esc to finish')
}
function togglePencil(){
 ruler=null
 if(sectionType===4)return say('Choose a vertical section for picking')
 pencil=!pencil;$('pickTool').textContent=pencil?'✓ Picking':'Pick'
 say(pencil?'Picking '+horizons[active].name+' · Esc to finish':'Picking off')
}
function snapped(j,z){
 if(!snap)return z
 let best=-Infinity,index=z
 for(let k=Math.max(0,z-snapGate);k<=Math.min(D.n-1,z+snapGate);k++){
  let v=amp(j,k),strength=snap===1?v:snap===2?-v:Math.abs(v)
  if(strength>best||strength===best&&Math.abs(k-z)<Math.abs(index-z)){best=strength;index=k}
 }
 return index
}
function pickHorizon(j,z){
 if(!Number.isFinite(amp(j,z)))return say('No finite sample here')
 rememberPicks()
 if(picks[j]===z)delete picks[j];else picks[j]=snapped(j,z)
 horizons[active].visible=true;paint();say(horizons[active].name+' · '+(picks[j]===undefined?'Pick removed':'sample '+picks[j]))
}
function sectionIds(){
 if(sectionType===0)return X.map((_,x)=>at(x,A))
 if(sectionType===1)return Y.map((_,y)=>at(B,y))
 if(sectionType===2)return gather()
 return sectionType===3?pool:pathIds
}
function fillHorizon(){
 if(tab!==1||sectionType===4)return warn('Open a vertical section first')
 if(!snapSettings())return
 let ids=sectionIds(),start=-1,changes=[]
 for(let i=0;i<ids.length;i++){
  if(ids[i]<0){start=-1;continue}
  if(picks[ids[i]]===undefined)continue
  if(start>=0)for(let k=start+1;k<i;k++){
   let z=Math.round(picks[ids[start]]+(picks[ids[i]]-picks[ids[start]])*(k-start)/(i-start))
   if(Number.isFinite(amp(ids[k],z)))changes.push([ids[k],snapped(ids[k],z)])
  }
  start=i
 }
 if(!changes.length)return warn('Place two picks separated by a gap on this section')
 rememberPicks();for(let [j,z] of changes)picks[j]=z
 closeLab();paint();say('Filled '+changes.length+' picks on '+horizons[active].name)
}
function drawHorizons(a,b,w,h,m,n,id){
 c.save();c.beginPath();c.rect(a,b,w,h);c.clip()
 for(let layer of horizons){
  if(!layer.visible||!layer.values.length)continue
  let prev=null;c.fillStyle=layer.color;c.lineWidth=1.8
  for(let i=Math.max(0,Math.floor(-a*m/w)-1);i<Math.min(m,Math.ceil((W-a)*m/w)+1);i++){
   let z=layer.values[id(i,0)]
   if(z===undefined){prev=null;continue}
   let p=[a+w*(i+.5)/m,b+h*(z+.5)/n]
   if(prev)line(prev,p,layer.color)
   c.fillRect(p[0]-2,p[1]-2,4,4);prev=p
  }
 }
 c.restore()
}
function draw3DHorizons(P,w,h,n){
 c.save();c.lineWidth=2
 for(let layer of horizons){
  if(!layer.visible||!layer.values.length)continue
  for(let axis=0;axis<2;axis++){
   let prev=null
   for(let i=0;i<(axis?w:h);i++){
    let x=axis?i:B,y=axis?A:i,z=layer.values[at(x,y)]
    if(z===undefined){prev=null;continue}
    let pos=P((x+.5)/w,(y+.5)/h,(z+.5)/n)
    if(prev)line(prev,pos,layer.color)
    c.fillStyle=layer.color;c.fillRect(pos[0]-1.5,pos[1]-1.5,3,3);prev=pos
   }
  }
 }
 c.restore()
}
function horizonMap(){
 if(!pool.some(j=>picks[j]!==undefined))return warn('No picks in this selection')
 closeLab();field=31;coords=volume?0:4;switchTab(4)
}
function horizonCSV(){
 let chunks=['Horizon,Trace,Inline,Crossline,Sample,Time_ms\n']
 for(let h of horizons)h.values.forEach((z,j)=>chunks.push([h.name,metric(j,-1),val(j,20),val(j,21),z,D.dt?originTime+z*D.dt:''].join(',')+'\n'))
 download(new Blob(chunks),'horizons.csv')
}
async function importPicks(file){
 if(!file)return
 try{
  if(file.size>64000000)throw Error('Pick file exceeds 64 MB')
  let lines=(await file.text()).trim().split(/\r?\n/),incoming=new Map()
  if(lines.shift()!=='Horizon,Trace,Inline,Crossline,Sample,Time_ms')throw Error('Use a Seis3D horizons CSV')
  for(let line of lines){
   let [name,t,il,xl,s,ms]=line.split(','),j=Number(t)-1-(D.offset||0),z=Number(s)
   if(!validLayerName(name)||!s||!Number.isInteger(z)||z<0||z>=D.n||!Number.isInteger(j)||j<0||j>=D.count||String(val(j,20))!==il||String(val(j,21))!==xl||D.dt&&ms&&Math.abs(originTime+z*D.dt-Number(ms))>1e-5)throw Error('Invalid or mismatched picks near trace '+t)
   if(!incoming.has(name))incoming.set(name,[])
   if(incoming.size>12)throw Error('Too many layers')
   incoming.get(name)[j]=z
  }
  if(!incoming.size||new Set([...incoming.keys(),...horizons.map(h=>h.name)]).size>12)throw Error('Import 1–12 layers total')
  for(let [name,values] of incoming){
   let h=horizons.find(h=>h.name===name)
   if(h&&Object.keys(values).some(j=>h.values[j]!==undefined&&h.values[j]!==values[j]))throw Error('Conflicting picks for '+name+'. Rename the layer or clear it first.')
  }
  for(let [name,values] of incoming){
   let h=horizons.find(h=>h.name===name)
   if(!h)horizons.push({name,values,color:colorSet[horizons.length%colorSet.length],visible:true})
   else Object.assign(h.values,values)
  }
  historyOps=[];activateHorizon(horizons.findIndex(h=>h.name===incoming.keys().next().value));horizonPanel()
 }catch(e){warn(e.message)}
}
document.addEventListener('keydown',e=>{
 if(lab.open||$('dlg').open||tab!==1||e.target.matches('input,textarea,select'))return
 if(e.key==='Escape'&&ruler){ruler=null;paint()}
 if(e.key==='Escape'&&pencil)togglePencil()
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undoPicks()}
})

// Estimate an apparent slope or a two-point moveout hyperbola on a shot gather.
let ruler=null
function velocityPanel(){
 if(sectionType!==2||D.shape||!D.dt||timingIssue||D.variable)return say('Choose a shot gather with uniform timing')
 panel('Apparent velocity',`<p>Pick two arrivals on the same shot. The x coordinate is signed source–receiver offset from byte 37. Confirm the distance unit and time datum first.</p>
 <div class=row>${choice('curve',['Linear arrival','Hyperbolic moveout'])} ${choice('unit',['m','ft'])}</div>
 <p>Linear velocity uses the absolute slope. The hyperbola assumes a horizontal reflector and fits t² = t₀² + x²/v². This is a two-point estimate, not a velocity analysis.</p>
 <div class=row><button class=primary onclick="beginRuler()">Pick two points</button><button onclick="ruler=null;closeLab();paint()">Clear</button></div>`)
}
function beginRuler(){
 pencil=false;clearInterval(shotTimer);shotTimer=null
 ruler={shot:S,kind:num('curve'),unit:num('unit')?'ft':'m',points:[]}
 closeLab();switchTab(1);say('Velocity • click the first arrival')
}
function velocityPoint(j,z){
 let r=ruler,t=(originTime+D.dt*z)/1000,x=val(j,5)
 if(!r.points.length){r.points.push({x,t,j,z});paint();say('Velocity • click the second arrival');return}
 let p=r.points[0]
 if(!r.kind){
  if(p.x===x||p.t===t)return say('Choose a different time and offset')
  r.slope=(t-p.t)/(x-p.x);r.velocity=1/Math.abs(r.slope);r.t0=t-x*r.slope
 }else{
  let v2=(x*x-p.x*p.x)/(t*t-p.t*p.t),intercept=t*t-x*x/v2
  if(!(v2>0&&Number.isFinite(v2)&&intercept>=0&&t>0&&p.t>0))return say('Invalid hyperbola • pick a different second point')
  r.velocity=Math.sqrt(v2);r.t0=Math.sqrt(intercept)
 }
 r.points.push({x,t,j,z});paint();say('Two-point estimate · choose Velocity to measure again')
}
function drawRuler(a,b,w,h,m,n,id){
 if(!ruler||sectionType!==2||S!==ruler.shot||tab!==1)return
 let r=ruler
 c.save();c.beginPath();c.rect(a,b,w,h);c.clip();c.lineWidth=2
 let prev=null
 for(let i=0;i<m;i++){
  let j=id(i,0),x=a+(i+.5)*w/m,offset=val(j,5)
  if(r.points.length===2){
   let t=r.kind?Math.hypot(r.t0,offset/r.velocity):r.t0+r.slope*offset
   let pt=[x,b+((t*1000-originTime)/D.dt+.5)*h/n]
   if(prev)line(prev,pt,'#ffe75b')
   prev=pt
  }
  for(let p of r.points)if(p.j===j){c.fillStyle='#ffba33';c.fillRect(x-4,b+(p.z+.5)*h/n-4,8,8)}
 }
 c.restore()
 label(r.points.length===2?'V ≈ '+numberText(r.velocity)+' '+r.unit+'/s · t₀ '+numberText(r.t0*1000)+' ms':'Pick arrival '+(r.points.length+1)+' / 2',16,L-16,'#ffe75b')
}

// Probe with the same worker that decodes the survey. No amplitude allocation.
function segyDialog(f){
 const formats=[0,1,2,3,5,6,8,10,11,16,7,9,12,15]
 panel('Open SEG-Y',`<p>${escapeText(f.name)} · ${numberText(f.size/1e6)} MB</p>
 <form id=segySettings>
 <h3>Geometry and trace headers</h3>
 <label class=singleField>Geometry ${choice('geometry',['Auto-detect','Shot gathers','3D stacked volume'],$('importMode').selectedIndex)}</label>
 <div class=fields>${input('lineByte','Inline byte',189,1)}${input('crossByte','Crossline byte',193,1)}</div>
 <small>Trace header bytes 1–240 · signed 32-bit. Try 9 / 21 for legacy grids if documented.</small>
 <h3>File layout</h3>
 <div class=fields><label>Revision ${choice('revision',['Auto','Rev 0','Rev 1','Rev 2','Rev 2.1'])}</label>
 <label>Byte order ${choice('endian',['Auto','Big','Little'])}</label></div>
 <details><summary>Record layout overrides</summary>
 <p>Leave blank to read the file headers. A sample count forces fixed records.</p>
 <label class=singleField>Sample format ${choice('encoding',['Auto','1 IBM32','2 Int32','3 Int16','5 IEEE32','6 IEEE64','8 Int8','10 UInt32','11 UInt16','16 UInt8','7 Int24','9 Int64','12 UInt64','15 UInt24'])}</label>
 <div class=fields>${input('sampleCount','Samples / trace','',1)}${input('sampleInterval','Interval (µs)')}
 ${input('firstByte','First trace byte (1-based)','',1)}</div></details></form>
 <p id=layoutInfo aria-live=polite></p><div id=traceExamples></div>
 <details><summary>Text header</summary><pre id=segyText style="overflow:auto;max-height:16em"></pre></details>
 <div class=actions><button id=skipSegy>Skip · use defaults</button><button class=primary id=readSegy>Load</button></div>`)
 const mode=$('importMode').selectedIndex
 let job
 const settings=$('segySettings')
 function stopProbe(){
  // A queued close from the previous dialog can arrive after this one opens.
  if(lab.open&&settings.isConnected)return
  job?.terminate()
  lab.removeEventListener('close',stopProbe)
 }
 lab.addEventListener('close',stopProbe)
 $('skipSegy').onclick=()=>{closeLab();openFile(f,0,false,{mode})}
 function refresh(){
  job?.terminate()
  $('readSegy').disabled=true
  $('traceExamples').replaceChildren()
  $('segyText').textContent=''
  $('layoutInfo').textContent='Reading headers…'
  const mapping=[num('lineByte'),num('crossByte')]
  const error=msg=>{$('layoutInfo').textContent=msg}
  if(!validMap(mapping))return error('Choose two non-overlapping four-byte words within bytes 1–240.')
  for(const id of ['sampleCount','sampleInterval','firstByte']){
   const el=$(id)
   if(!el.validity.valid||el.value!==''&&num(id)<(id==='firstByte'?3601:Number.MIN_VALUE))return error('Check the record layout values. First trace must start at byte 3601 or later.')
  }
  const options={mapping,mode:num('geometry'),rev:[undefined,0,1,2,2.1][num('revision')],
   little:[undefined,false,true][num('endian')],fmt:formats[num('encoding')],
   n:num('sampleCount'),interval:num('sampleInterval'),start:num('firstByte')?num('firstByte')-1:0}
  job=decodeJob()
  job.onerror=e=>error(e.message)
  job.onmessage=({data:d})=>{
   job.terminate()
   if(d.error)return error(d.error)
   $('layoutInfo').textContent='Rev '+d.rev+' · '+(d.little?'little':'big')+' endian · format '+d.fmt+' · sort '+d.sort+
    ' · '+d.n+' samples · '+numberText(d.dt*1000)+' µs · first byte '+(d.start+1)+' · '+
    (Number.isInteger(d.count)?d.count.toLocaleString()+' traces if fixed':'variable or inconsistent length')+([2,6,9,10,12].includes(d.fmt)?' · Float32 working precision may round samples.':'')
   const layout=segyLayout(d)
   if(layout){
    $('layoutInfo').textContent+=' · '+layoutSummary(layout)
    if(layout.declaredTraces&&Number.isInteger(d.count)&&String(d.count)!==layout.declaredTraces)
     $('layoutInfo').textContent+=' · Declared count differs from fixed estimate.'
   }
   $('segyText').textContent=d.text
   const rows=d.samples.map(([i,h])=>[i,...mapping.map(p=>h.getInt32(p-1,d.little)),h.getInt32(8,d.little),h.getUint16(114,d.little),h.getUint16(116,d.little)])
   $('traceExamples').innerHTML='<small>Estimated positions assuming fixed records</small><table><tr><th>Trace</th><th>Inline</th><th>Crossline</th><th>Shot</th><th>Samples</th><th>µs</th></tr>'+
    rows.map(row=>'<tr><td>'+row.join('</td><td>')+'</td></tr>').join('')+'</table>'
   if(rows.some(row=>row[4]&&row[4]!==d.n))$('traceExamples').insertAdjacentHTML('beforeend','<p>Trace sample counts differ from the proposed layout. Check for cropped or variable records.</p>')
   $('readSegy').disabled=false
   $('readSegy').onclick=()=>{closeLab();openFile(f,0,false,options)}
  }
  job.postMessage({f,options,probe:true})
 }
 $('segySettings').oninput=refresh
 $('segySettings').onsubmit=e=>e.preventDefault()
 refresh()
}

// Fit world XY from three independent annotation pairs. Validate the fourth
// point before publishing positions, including coordinates for cropped areas.
const gridTransforms=new WeakMap()
function worldTransform(d){
 if(d.format!=='ZGY'||d.indexAxes)return null
 if(gridTransforms.has(d))return gridTransforms.get(d)
 gridTransforms.set(d,null)
 let points
 try{points=JSON.parse(d.text).controlPoints}catch{return null}
 if(!Array.isArray(points)||points.length!==4||!points.every(p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)))return null
 const [a,b,c,last]=points
 const delta=p=>p.map((v,i)=>v-a[i])
 const u=delta(b),v=delta(c),det=u[0]*v[1]-u[1]*v[0]
 const worldDet=u[2]*v[3]-u[3]*v[2]
 if(!det||!Number.isFinite(det)||!worldDet||!Number.isFinite(worldDet))return null
 function xy(il,xl){
  const s=((il-a[0])*v[1]-(xl-a[1])*v[0])/det
  const t=(u[0]*(xl-a[1])-u[1]*(il-a[0]))/det
  return [a[2]+s*u[2]+t*v[2],a[3]+s*u[3]+t*v[3]]
 }
 const [x,y]=xy(last[0],last[1])
 const span=Math.max(Math.hypot(u[2],u[3]),Math.hypot(v[2],v[3]))
 if(!Number.isFinite(x+y)||Math.hypot(x-last[2],y-last[3])>Math.max(1e-6,span*1e-6))return null
 gridTransforms.set(d,xy)
 return xy
}
function gridFootprint(){
 if(D.format!=='ZGY')return ''
 const xy=worldTransform(D)
 if(!xy)return '<p>World XY unavailable. Check the annotation axes and four control points.</p>'
 const {x,y}=D.cropAxis
 const pairs=[[y[0],x[0]],[y.at(-1),x[0]],[y.at(-1),x.at(-1)],[y[0],x.at(-1)]]
 const points=pairs.map(p=>xy(...p))
 const span=i=>points.map(p=>p[i])
 const min=i=>Math.min(...span(i)),max=i=>Math.max(...span(i))
 const scale=Math.min(310/(max(0)-min(0)||1),160/(max(1)-min(1)||1))
 const positions=points.map(([a,b])=>[200+(a-(min(0)+max(0))/2)*scale,106-(b-(min(1)+max(1))/2)*scale])
 const fmt=n=>Number(n.toFixed(5))
 return `<section style="break-inside:avoid"><h3>ZGY grid footprint</h3>
 <svg viewBox="0 0 400 214" style="width:100%;max-height:215px" role="img" aria-label="Loaded bin centres, positive Y upward">
 <rect width="400" height="214" fill="#102736" rx="6"/><polygon points="${positions.join(' ')}" fill="#174b50" stroke="#54dac7" stroke-width="2"/>
 ${positions.map(([a,b],i)=>'<circle cx="'+a+'" cy="'+b+'" r="10" fill="#94f5df"/><text x="'+a+'" y="'+(b+4)+'" fill="#102736" text-anchor="middle">'+(i+1)+'</text>').join('')}
 <text x="12" y="22" fill="white">↑ Y</text><text x="358" y="200" fill="white">X →</text></svg>
 <table><tr><th>Corner</th><th>Inline</th><th>Crossline</th><th>World X</th><th>World Y</th></tr>
 ${pairs.map((pair,i)=>'<tr><td>'+(i+1)+'</td>'+[...pair,...points[i]].map(n=>'<td>'+fmt(n)+'</td>').join('')+'</tr>').join('')}</table>
 <p>Loaded grid centres in native coordinate units. Derived from control points. Confirm units and CRS before spatial use.</p></section>`
}
