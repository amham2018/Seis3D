// SEG SPS 2.1, Point and Relation Record Specification, pp. 10–11.
// Fixed columns are one-based. Keep F10.2 identifiers in integer hundredths.
'use strict'
function spsParse(text,kind){
 const stations=new Map(),relations=new Map(),shots=new Map(),repeats=[]
 let version=false,metres=false,total=0,duplicates=0,line=0
 function require(ok,message){
  if(!ok)throw Error(kind+' line '+line+' · '+message)
 }
 for(const row of text.split(/\r\n?|\n/)){
  line++
  if(!row.trim())continue
  require(row.length<=80&&/^[ -~]+$/.test(row),'Expected up to 80 printable ASCII columns.')
  if(row[0]==='C')continue
  if(row[0]==='H'){
   const value=row.slice(32).trim().replace(/;$/,'').trim()
   if(row.startsWith('H00')){
    require(!version&&/^SPS\s+2\.1$/i.test(value),'Expected one H00 with SPS 2.1.')
    version=true
   }
   if(row.startsWith('H20 ')){
    require(!metres&&/^MET(ER|RE)S?$/i.test(value),'Expected one H20 in metres.')
    metres=true
   }
   if(row.startsWith('H201'))require(/^1(?:\.0*)?$/.test(value),'Only factor 1 is supported.')
   continue
  }
  require(version&&metres,'H00 SPS 2.1 and H20 metre headers required before data.')
  require(row[0]===kind,'Expected a '+kind+' record.')
  function number(col,width,places=0,fallback=null){
   const field=row.slice(col-1,col-1+width).trim()
   if(!field&&fallback!==null)return fallback
   const parts=field.split('.')
   require((places?/^[+-]?\d+(?:\.\d*)?$/:/^\d+$/).test(field)&&
    (parts[1]?.length||0)<=places,'Invalid number at column '+col+'.')
   // The decimal point is implied when absent.
   return parts.length===1?Number(field):Number(parts[0]+parts[1].padEnd(places,'0'))
  }
  function index(col){
   const i=number(col,1,0,1)
   require(i>=1,'Index must be 1–9 at column '+col+'.')
   return i
  }
  const id=(l,p,i)=>[l/100,p/100,i].join('/')
  const name=(col,pt,i)=>id(number(col,10,2),number(pt,10,2),index(i))
  if(kind!=='X'){
   require(row.length>=65&&row.slice(21,23)==='  ','Check fixed point columns 22–23 and 47–65.')
   const key=name(2,12,24),x=number(47,9,1),y=number(56,10,1)
   const omit=row.slice(24,26).trim()==='KL'
   if(stations.has(key)){duplicates++;repeats.push({key,line});stations.set(key,null)}
   else stations.set(key,{x,y,omit})
   require(++total<=50000,'Limit of 50,000 point records exceeded.')
   continue
  }
  require(row.length>=79,'Incomplete relation record.')
  const record=number(8,8),source=name(18,28,38),first=number(39,5),last=number(44,5)
  const rl=number(50,10,2),a=number(60,10,2),b=number(70,10,2),ri=index(80)
  require(record<=16777216&&index(16)===1&&index(49)===1,'Requires one record and one channel per station.')
  const identity=[source,row.slice(1,7).trim(),index(17)].join('|')
  require(!shots.has(record)||shots.get(record)===identity,'Ambiguous tape, instrument or source for this record.')
  shots.set(record,identity)
  const span=last-first
  require(first>0&&span>=0&&(span?b!==a&&(b-a)%span===0:b===a),'Check channels and uniform receiver spacing.')
  total+=span+1
  require(total<=50000,'Limit of 50,000 planned channels exceeded.')
  const step=span?(b-a)/span:0
  for(let channel=first;channel<=last;channel++){
   const key=record+'/'+channel
   if(relations.has(key)){duplicates++;repeats.push({key,line});relations.set(key,null)}
   else relations.set(key,{source,receiver:id(rl,a+(channel-first)*step,ri),line})
  }
 }
 require(total,'No data records.')
 return {total,duplicates,stations,relations,repeats}
}

function spsCompare(texts,spacing,tolerance){
 const [s,r,x]=texts.map((text,i)=>spsParse(text,'SRX'[i]))
 const grid=makeFoldGrid(['0','0',String(spacing)],3,raw,false,false)
 const bins=new Map(),rows=[],seen=new Map()
 const plans=new Map()
 let planned=0,observed=0
 function add(pair,kind){
  const key=pair.join(',')
  if(!bins.has(key))bins.set(key,{key,east:pair[0]*spacing,north:pair[1]*spacing,plan:0,actual:0})
  bins.get(key)[kind]++
  return key
 }
 function vector(dx,dy){
  return {distance:Math.hypot(dx,dy),azimuth:dx||dy?(Math.atan2(dx,dy)*180/Math.PI+360)%360:null}
 }
 for(const [key,rel] of x.relations){
  const flags=[]
  const plan={...rel,flags}
  plans.set(key,plan)
  if(!rel){flags.push('Duplicate X');continue}
  function resolve(file,id,label){
   const point=file.stations.get(id)
   if(!point||point.omit)flags.push((point===null?'Duplicate ':point?'Omitted ':'Missing ')+label)
   return point
  }
  const a=resolve(s,rel.source,'S'),b=resolve(r,rel.receiver,'R')
  if(flags.length)continue
  planned++
  const cell=add([Math.floor((a.x+b.x)/(20*spacing)),Math.floor((a.y+b.y)/(20*spacing))],'plan')
  plan.expected={cell,xy:[a.x,a.y,b.x,b.y].map(v=>v/10),...vector((b.x-a.x)/10,(b.y-a.y)/10)}
 }
 const keyAt=j=>raw(j,9)+'/'+raw(j,13)
 for(let j=0;j<D.count;j++){
  const key=keyAt(j)
  seen.set(key,(seen.get(key)||0)+1)
 }
 for(let j=0;j<D.count;j++){
  const key=keyAt(j),plan=plans.get(key),expected=plan?.expected
  const flags=plan?[...plan.flags]:['No relation']
  if(seen.get(key)>1)flags.push('Duplicate trace')
  const row={key,trace:sourceId(j),plan,flags,offset:raw(j,37),units:raw(j,89,2),scalar:raw(j,71,2)}
  rows.push(row)
  if(![0,1,10,100,1000,10000].includes(Math.abs(row.scalar))){flags.push('Invalid scalar');continue}
  const v=acquisitionVector(j)
  if(v.distance==null){flags.push(v.issue);continue}
  const xy=[73,77,81,85].map(b=>raw(j,b)*scalar(row.scalar))
  row.actual={cell:add(grid.locate(j),'actual'),xy,distance:v.distance,azimuth:v.az??null}
  observed++
  if(!expected)continue
  const delta=xy.map((value,i)=>value-expected.xy[i])
  row.sourceError=Math.hypot(delta[0],delta[1])
  row.receiverError=Math.hypot(delta[2],delta[3])
  row.offsetError=Math.abs(row.offset)-expected.distance
  row.azimuthError=v.az==null||expected.azimuth==null?null:((v.az-expected.azimuth+540)%360)-180
  function stationError(error,base,label){
   if(error<=tolerance)return
   const swap=Math.hypot(xy[base]-expected.xy[base+1],xy[base+1]-expected.xy[base])
   flags.push(label+(swap<=tolerance?' XY swap?':' XY'))
  }
  stationError(row.sourceError,0,'Source')
  stationError(row.receiverError,2,'Receiver')
  if(Math.abs(row.offsetError)>tolerance)flags.push('Offset')
  if(row.actual.cell!==expected.cell)flags.push('Fold bin')
 }
 for(const [key,plan] of plans)if(!seen.has(key))rows.push({key,trace:null,plan,flags:['Missing trace',...plan.flags]})
 const fold=Array.from(bins.values()).sort((a,b)=>Math.abs(b.actual-b.plan)-Math.abs(a.actual-a.plan)||a.north-b.north||a.east-b.east)
 const counts={traces:D.count,channels:x.total,planned,observed,exceptions:rows.filter(row=>row.flags.length).length,
  changedBins:fold.filter(b=>b.plan!==b.actual).length,duplicateS:s.duplicates,duplicateR:r.duplicates,duplicateX:x.duplicates}
 return {schema:'seis3d.sps.v1',spacing,tolerance,units:'m',origin:[0,0],azimuth:'clockwise from grid north, degrees',
  repeatedKeys:{S:s.repeats,R:r.repeats,X:x.repeats},counts,fold,rows}
}

function spsReview(){
 const source=D
 const supported=D.bin&&!D.preview&&!D.shape&&!D.region&&!D.sourceIds&&!D.offset&&D.total===D.count&&
  D.count<=50000&&new DataView(D.bin).getUint16(54,D.little)===1&&headerMode(D)==='Acquisition'
 if(!supported)return panel('SPS geometry review','<p>Open a complete acquisition SEG-Y in metres with up to 50,000 traces. Check the binary measurement system and acquisition mode in Run QC.</p>')
 panel('SPS geometry review',`<div id=spsDesk>
 <div class=row><strong>${escapeText(D.name)}</strong> · ${D.count.toLocaleString()} original headers · All traces
 <span class=push>SEG SPS 2.1 · Grid metres</span></div>
 <div id=spInput>
 <label>Source S<input type=file id=spS></label><label>Receiver R<input type=file id=spR></label><label>Relation X<input type=file id=spX></label>
 </div>
 <div class=row><label>Bin size (m) <input type=number id=spBin value=25 min=1 max=100000></label>
 <label>XY / offset tolerance (m) <input type=number id=spTol value=1 min=0 step=any></label>
 <button class=primary id=spRun>Compare</button><button id=spJson disabled>Review JSON</button></div>
 <div id=spStatus role=status>Choose three local files. Verify the same grid and datum before comparing. Filters on the seismic display are ignored.</div>
 <div id=spResults hidden>
 <div class=row><b>Midpoint fold</b><select aria-label="Fold display" id=spView><option>Plan extent</option><option>Full extent</option><option>Bin table</option></select><button id=spReset>All bins</button><span id=spCell></span>
 <label class=push>Trace review <select id=spFilter><option>All records</option><option>Exceptions</option><option>Missing traces</option></select></label></div>
 <div id=spSplit>
 <div id=spMapPane><div class=spScroll><canvas id=spMap aria-label="Midpoint fold difference, file minus SPS. Choose Bin table to inspect each bin."></canvas></div>
 <div class=row id=spLegend><span>− Lower</span><span>Equal</span><span>+ Higher</span> File − SPS</div></div>
 <div id=spBinPane hidden><div class=spScroll><table><thead><tr><th>E (m)</th><th>N (m)</th><th>SPS</th><th>File</th><th>Δ</th></tr></thead><tbody id=spBins></tbody></table></div>
 <div class=row><span id=spBPage></span><button class=push id=spBBack>Previous</button><button id=spBNext>Next</button></div></div>
 <div><div class=spScroll><table><thead><tr><th>FFID / Ch</th><th>Trace</th><th>Offset (m)</th><th>Δ az (°)</th><th>Findings</th></tr></thead><tbody id=spRows></tbody></table></div>
 <div class=row><span id=spRPage></span><button class=push id=spRBack>Previous</button><button id=spRNext>Next</button></div></div>
 </div>
 <div class=row><b id=spKey></b><span id=spStation></span><button id=spOpen class=push>Open trace</button></div>
 <div class=spScroll id=spInspect></div></div>
 <details><summary>Geometry rules and limits</summary><p>One recording and one component per X spread. Use uniform receiver numbering and unit channel increments. Match bytes 9 and 13 to field record and channel. No coordinate transformation. Header unit code 1 required. Plan extent fits the located SPS bins. Choose Full extent for outliers and Bin table for exact differences or keyboard access. Map bounds and bins show lower left corners from grid zero. Fold counts valid midpoint positions, including repeated recorded traces. Missing or ambiguous planned positions are excluded. A bin selects either planned or recorded positions. Offset flags compare the magnitude of the signed offset at byte 37 with horizontal SPS distance. A possible swap means exchanging E and N brings the station inside tolerance. Azimuth is clockwise from grid north. The signed residual is file minus plan wrapped to [−180°, 180°). JSON includes local file names, coordinates and all compared records. Keep the report private.</p></details>
 </div>`)
 const el=id=>$('sp'+id),desk=$('spsDesk')
 const status=el('Status'),files=['S','R','X'].map(el)
 const fmt=x=>x==null?'—':String(+x.toFixed(4))
 let report,cell,selected,filtered,binPage=0,rowPage=0,generation=0
 function reset(){
  generation++;report=null;cell=null;selected=null;filtered=null
  el('Json').disabled=el('Results').hidden=true
  status.textContent='Run Compare to update the review.'
 }
 for(const field of [...files,el('Bin'),el('Tol')])field.oninput=reset
 function select(row,tr){
  selected=row
  for(const node of el('Rows').rows)node.classList.toggle('chosen',node===tr)
  el('Open').disabled=!row?.trace
  el('Key').textContent=row?'FFID / Ch '+row.key:'No matching records'
  el('Station').textContent=row?.plan?.source?'S '+row.plan.source+'   ·   R '+row.plan.receiver+'   ·   X line '+row.plan.line:''
  el('Inspect').replaceChildren()
  if(!row)return
  const {plan,actual}=row,e=plan?.expected
  function line(title,values){
   return '<tr><th>'+title+'</th>'+values.map(x=>'<td>'+fmt(x)+'</td>').join('')+'</tr>'
  }
  function geometry(v){return [...(v?.xy||Array(4).fill(null)),v?.distance,v?.azimuth]}
  el('Inspect').innerHTML='<table><thead><tr><th>Grid</th><th>Source E</th><th>Source N</th><th>Receiver E</th><th>Receiver N</th><th>Distance (m)</th><th>Azimuth (°)</th></tr></thead><tbody>'+
   line('SPS',geometry(e))+line('SEG-Y',geometry(actual))+
   (actual&&e?line('Δ file − SPS',[...actual.xy.map((x,i)=>x-e.xy[i]),actual.distance-e.distance,row.azimuthError]):'')+'</tbody></table>'
 }
 function pageInfo(prefix,start,total){
  el(prefix+'Page').textContent=total?(start+1)+'–'+Math.min(start+50,total)+' of '+total:'No matches'
  el(prefix+'Back').disabled=start===0
  el(prefix+'Next').disabled=start+50>=total
 }
 function table(id,items,start,columns,click){
  const body=el(id)
  body.replaceChildren()
  for(const item of items.slice(start,start+50)){
   const tr=body.insertRow(),[first,...rest]=columns(item)
   const button=document.createElement('button')
   button.textContent=first
   tr.insertCell().append(button)
   for(const value of rest)tr.insertCell().textContent=value
   tr.onclick=()=>click(item,tr)
   if(id==='Bins'){
    const peak=report.fold[0]
    const extent=Math.abs(peak.actual-peak.plan)||1
    const bar=document.createElement('i')
    const change=item.actual-item.plan
    bar.className=change<0?'loss':'gain'
    bar.style.width=45*Math.abs(change)/extent+'%'
    tr.lastChild.prepend(bar)
    tr.classList.toggle('chosen',item.key===cell)
    if(item.plan!==item.actual)tr.lastChild.className='changed'
   }
  }
  body.closest('.spScroll').scrollTop=0
 }
 function rows(){
  table('Rows',filtered,rowPage,r=>[r.key,r.trace??'—',r.offset??'—',fmt(r.azimuthError),r.flags.join(' · ')||'Clear'],select)
  pageInfo('R',rowPage,filtered.length)
  select(filtered[rowPage],el('Rows').rows[0])
 }
 function filter(){
  const mode=el('Filter').selectedIndex
  filtered=report.rows.filter(r=>(!cell||r.plan?.expected?.cell===cell||r.actual?.cell===cell)&&
   (!mode||(mode===1?r.flags.length:!r.trace)))
  rowPage=0;rows()
 }
 // Fit equal-scale cells to the plan so a single misplaced station cannot
 // compress the entire survey. Full extent always includes observed outliers.
 const surface=el('Map')
 let atPixel
 function drawMap(){
  if(!report||!surface.clientWidth||!surface.clientHeight||!desk.isConnected)return
  const {fold,spacing}=report
  const w=surface.clientWidth,h=surface.clientHeight,dpr=window.devicePixelRatio||1
  surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr)
  const ctx=surface.getContext('2d')
  ctx.scale(surface.width/w,surface.height/h)
  const style=getComputedStyle(desk),ink=style.color
  const planOnly=el('View').selectedIndex===0&&report.counts.planned>0
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity
  for(const b of fold){
   if(planOnly&&!b.plan)continue
   west=Math.min(west,b.east);east=Math.max(east,b.east)
   south=Math.min(south,b.north);north=Math.max(north,b.north)
  }
  el('View').options[0].disabled=!report.counts.planned
  if(!report.counts.planned)el('View').selectedIndex=1
  atPixel=null
  ctx.fillStyle=ink;ctx.font='12px monospace'
  if(!fold.length){ctx.fillText('No located bins',12,24);return}
  const cols=(east-west)/spacing+1,rows=(north-south)/spacing+1
  const step=Math.min((w-16)/cols,(h-48)/rows)
  const x0=(w-step*cols)/2,y0=(h-step*rows)/2
  const lookup=new Map()
  const peak=Math.abs(fold[0].actual-fold[0].plan)||1
  let outside=0,marker
  // Highest absolute discrepancies remain visible at subpixel resolutions.
  for(let i=fold.length-1;i>=0;i--){
   const b=fold[i],delta=b.actual-b.plan
   if(b.east<west||b.east>east||b.north<south||b.north>north){outside++;continue}
   const x=x0+(b.east-west)/spacing*step,y=y0+(north-b.north)/spacing*step
   lookup.set(b.key,b)
   ctx.fillStyle=delta>0?style.getPropertyValue('--a'):(delta<0?'#d58d44':'#778897')
   ctx.globalAlpha=delta?0.48+0.52*Math.abs(delta)/peak:0.32
   const size=Math.max(1,step-(step>4?1:0))
   ctx.fillRect(x,y,size,size)
   ctx.globalAlpha=1
   if(b.key===cell)marker=[x,y]
  }
  ctx.fillStyle=ctx.strokeStyle=ink
  if(marker)ctx.strokeRect(marker[0],marker[1],step,step)
  ctx.fillText('N ↑  '+south+' … '+north+' m',8,16)
  ctx.fillText('E →  '+west+' … '+east+' m',8,h-7)
  ctx.textAlign='right'
  ctx.fillText(outside+' bins outside',w-8,16)
  if(step<1){ctx.fillText('Use table to select',w-8,h-7);return}
  atPixel=event=>{
   const rect=surface.getBoundingClientRect()
   const col=Math.floor(((event.clientX-rect.left)*w/rect.width-x0)/step)
   const row=Math.floor(((event.clientY-rect.top)*h/rect.height-y0)/step)
   return lookup.get([west/spacing+col,north/spacing-row].join(','))
  }
 }
 surface.onmousemove=event=>{
  const b=atPixel?.(event)
  surface.title=b?'E '+b.east+' · N '+b.north+' m · SPS '+b.plan+' · File '+b.actual:''
 }
 surface.onclick=event=>{
  const b=atPixel?.(event)
  if(b){binPage=50*Math.floor(report.fold.indexOf(b)/50);pickBin(b)}
 }
 const observer=new ResizeObserver(()=>{
  if(!desk.isConnected){observer.disconnect();return}
  drawMap()
 })
 observer.observe(surface)
 lab.addEventListener('close',()=>observer.disconnect(),{once:true})
 function pickBin(b){
  cell=b.key;el('Cell').textContent='E '+b.east+' · N '+b.north;bins();filter()
 }
 el('View').onchange=()=>{
  el('MapPane').hidden=el('View').selectedIndex===2
  el('BinPane').hidden=!el('MapPane').hidden
  drawMap()
 }
 function bins(){
  table('Bins',report.fold,binPage,b=>[b.east,b.north,b.plan,b.actual,(b.actual>b.plan?'+':'')+(b.actual-b.plan)],pickBin)
  drawMap()
  pageInfo('B',binPage,report.fold.length)
 }
 el('Reset').onclick=()=>{cell=null;el('Cell').textContent='';bins();filter()}
 el('Filter').onchange=filter
 el('BBack').onclick=()=>{binPage-=50;bins()}
 el('BNext').onclick=()=>{binPage+=50;bins()}
 el('RBack').onclick=()=>{rowPage-=50;rows()}
 el('RNext').onclick=()=>{rowPage+=50;rows()}
 el('Open').onclick=()=>{if(source===D&&selected?.trace){closeLab();linkTrace(selected.trace-1);switchTab(5)}}
 el('Json').onclick=()=>download(new Blob([JSON.stringify(report)],{type:'application/json'}),'Seis3D-SPS.json')
 el('Run').onclick=async()=>{
  reset()
  const ticket=generation
  const active=()=>ticket===generation&&source===D&&lab.open&&desk.isConnected
  const spacing=el('Bin').valueAsNumber,tolerance=el('Tol').valueAsNumber
  try{
   if(!Number.isInteger(spacing)||spacing<1||spacing>100000||!(tolerance>=0))throw Error('Use a whole bin size from 1 to 100,000 m and a nonnegative tolerance.')
   const input=files.map(node=>node.files[0])
   if(input.some(f=>!f||f.size>6*1024*1024))throw Error('Choose S, R and X files of up to 6 MiB each.')
   status.textContent='Reading SPS records…'
   const texts=await Promise.all(input.map(file=>file.text()))
   if(!active())return
   report=spsCompare(texts,spacing,tolerance)
   report.files={segy:source.name,S:input[0].name,R:input[1].name,X:input[2].name}
   const c=report.counts
   status.textContent='Fold bins changed '+c.changedBins+' / '+report.fold.length+'   ·   Located SPS '+c.planned+' / '+c.channels+
    '   ·   File '+c.observed+' / '+c.traces+'   ·   Exceptions '+c.exceptions+'   ·   Duplicates S / R / X   '+[c.duplicateS,c.duplicateR,c.duplicateX].join(' / ')
   el('Results').hidden=el('Json').disabled=false
   el('View').selectedIndex=0;el('View').onchange();el('Filter').selectedIndex=0;el('Cell').textContent='';binPage=0;bins();filter()
  }catch(e){if(active()){reset();status.textContent=e.message}}
 }
}
