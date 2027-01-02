// Seis3D 0.2 • Proprietary • All rights reserved
'use strict'
let gatherSelection='',receiverSelection=false
let previousData,sourceFile,originTime=0,timingIssue=false,processed=null,overlayData=null,overlayName="",
    opacity=.6,threshold=.5,order=0,pathIds=[],pool=[],stats,fold,undo=[],picks=[],pipeline='',factor=1,dtype='Int32',showProcessed=true,backup=null
const types=['Int8','Int16','Int32','Uint8','Uint16','Uint32','Float32','Float64']
fields.push(['Bin occupancy'],['RMS'],['Peak magnitude'],['Dead trace'],['Azimuth °'],['Absolute offset'],['Midpoint X'],['Midpoint Y'])
const isWindow=()=>D.total>D.count&&!D.preview
const traceStep=j=>D.shape||D.demo||D.options?.interval?D.dt||1:val(j,17)/1000||D.dt||1
const traceStart=j=>D.shape||D.demo?D.startMs||0:val(j,15)*(D.su||!D.rev?1:scalar(raw(j,215,2)))
function scalar(s){return s<0?-1/s:s||1}
function intervalConflict(j){
 const us=val(j,17)
 return D.binaryDt>0&&us>0&&Math.abs(us-D.binaryDt*1000)>1e-6
}
function prepare(d){
 $('slopeRange').value='0'
 clearGateMap();locatorCache=null;mapGate=false;trackSection=false;$('gateAttribute').selectedIndex=0
 gatherSelection='';receiverSelection=false
 stopProcessor();clearInterval(shotTimer);shotTimer=null;if(gpu){gpu.source=null;gpu.mask=null}
 processed=overlayData=stats=fold=backup=null;pipeline='';undo=[];picks=horizons[0].values;pathIds=[];order=0;showProcessed=true
 pool=Array.from({length:d.count},(_,i)=>i)
 H=new DataView(d.headers.buffer)
 originTime=traceStart(0)
 if(d.bin&&d.binaryDt==null){
  const bin=new DataView(d.bin)
  d.binaryDt=(d.rev>=2&&bin.getFloat64(72,d.little)||bin.getUint16(16,d.little))/1000
 }
 d.intervalConflicts=d.bin?pool.reduce((n,j)=>n+Number(intervalConflict(j)),0):0
 timingIssue=!!(d.intervalConflicts&&!d.options?.interval)||!d.shape&&!d.demo&&pool.some(j=>traceStart(j)!=originTime||traceStep(j)!=traceStep(0))
 if(!d.shape&&!d.demo){d.dt=timingIssue?0:d.options?.interval?d.options.interval/1000:val(0,17)/1000||d.dt;if(timingIssue)originTime=0}
 summary()
}
function summary(){
 $('activeLayer').hidden=!backup
 $('inspectResult').hidden=!resultMethods.has(backup)
 $('inspectGates').hidden=!volume||!gateFlags.has(backup)
 $('rawLayer').setAttribute('aria-pressed',!processed)
 $('resultLayer').setAttribute('aria-pressed',!!processed)
 $('layerInfo').textContent=backup?processLabel:''
 $('summary').textContent=pool.length.toLocaleString()+' / '+D.count.toLocaleString()+' traces'+(gatherSelection?' · '+gatherSelection:'')+(overlayData?' · ML layer':'')
}
function updateStatus(uncertain){
 let msg=(segyLayout(D)?.notices||[]).map(escapeText)
 if(D.lengthConflicts)msg.push(D.lengthConflicts+' trace sample counts conflict with the fixed layout. Using '+D.n+' samples from '+(D.options?.n?'the fixed record override.':'the binary header.'))
 if(D.preview)msg.push('Preview only • validating input')
 if(isWindow()){
  const plan=inlinePlan()
  const active=plan&&D.inlineCount
  const title=active?'Inline group '+(plan.page+1)+' / '+plan.pages:(volume?'3D':'2D')+' window'
  const extent=active?'IL '+val(0,20)+' → '+val(D.count-1,20)+' · XL '+val(0,21)+' → '+val(D.count-1,21)+'<br>':''
  msg.push('<strong>'+title+'</strong><br>'+extent+'Traces '+(D.offset+1)+'–'+(D.offset+D.count)+' of '+D.total+
   '<br>Use Survey QC for a full file scan. Exports use this window.'+(D.source?
   (plan?'<div class=row><button id=inlineWindow onclick="toggleInlineWindow()">'+(active?'Return to trace window':'View complete inlines in 3D')+'</button></div>':'')+
   (active?'<form class=row onsubmit="event.preventDefault();goInline()"><label for=targetInline>Inline</label><input id=targetInline type=number required step=1 aria-label="Go to inline" placeholder="Line number"><button>Go</button></form>':'<div class=row>Start <input aria-label="First trace" id=firstTrace type=number min=1 max="'+D.total+'" value="'+(D.offset+1)+'"><button onclick="jump()">Go</button></div>')+
   '<div class=row><button onclick="jump(-1)" '+(!D.offset?'disabled':'')+'>Previous</button><button onclick="jump(1)" '+(D.offset+D.count>=D.total?'disabled':'')+'>Next</button></div>':''))
 }
 if(D.gridConfirmed&&!volume&&!D.preview)msg.push('Cannot build 3D here. Check inline and crossline bytes, repeated bins and timing in Survey scan.'+(isWindow()?' Try Index whole file.':''))
 if(uncertain)msg.push('Possible gathers. Verify shot and channel headers. For stacked data choose Confirmed stacked grid under Import mode and reopen.')
 if(D.indexAxes)msg.push('ZGY annotation step missing. Using index positions for the affected axis. Check Headers.')
 if(D.bin&&!D.binaryDt)msg.push('Missing binary sample interval. Verify trace timing.')
 if(D.intervalConflicts)msg.push(D.intervalConflicts+' trace intervals disagree with the binary header.'+(D.options?.interval?' Using interval override.':' Reopen with a verified interval override to enable timing.'))
 if(timingIssue)msg.push('Unresolved timing. Sections use sample indices. Inspect individual traces for time.')
 if(D.variable)msg.push('Variable lengths • blank padding. Displayed by sample.')
 if(D.su)msg.push('SU assumed '+(D.little?'little':'big')+' endian IEEE32. Verify grid bytes in Survey scan before using 3D.')
 $('status').innerHTML=msg.join('<br>')
 $('bench').inert=!!D.preview
}
// Split at row boundaries. Balance groups so a short tail still has two inlines.
function inlinePlan(){
 if(!D.source||D.shape?.length!==3||!D.options?.axes||D.preview||D.region)return
 const [rows,cols]=D.shape
 const pages=Math.ceil(rows/Math.floor(D.capacity/cols))
 if(cols<2||rows*cols!==D.total||!(pages>=2&&rows>=2*pages))return
 const boundary=i=>Math.floor(i*rows/pages)*cols
 const groupFor=row=>Math.ceil((row+1)*pages/rows)-1
 return {page:groupFor(Math.floor(D.offset/cols)),pages,boundary,groupFor}
}
function goInline(){
 const plan=inlinePlan()
 if(!plan||!D.inlineCount||!volume)return
 const [origin,step]=D.options.axes.inline
 const line=$('targetInline').valueAsNumber,row=(line-origin)/step
 if(!Number.isSafeInteger(line)||!Number.isInteger(row)||row<0||row>=D.shape[0]){
  say('Choose an inline from '+origin+' to '+(origin+(D.shape[0]-1)*step)+' in steps of '+Math.abs(step))
  return
 }
 const i=plan.groupFor(row)
 if(i!==plan.page)return openInlineGroup(plan,i,line)
 A=Y.indexOf(line)
 trace=at(B,A)
 switchTab(0,true)
}
// Keep the pending destination local to this dialog. A download request alone
// cannot tell us if the browser actually saved the CSV.
function changeSurveyWindow(offset,options,count=0,cursor=null){
 const current=D
 const last=Math.min(current.total,offset+(count||current.capacity))
 protectPicks('Source traces '+(offset+1).toLocaleString()+'–'+last.toLocaleString(),()=>{
  closeLab()
  openFile(current.source,offset,false,options,count,cursor)
 })
}
function protectPicks(destination,proceed){
 const current=D
 const layers=horizons.map(h=>({name:h.name,size:Object.keys(h.values).length})).filter(h=>h.size)
 if(!layers.length)return proceed(false)
 const origin=current.region||'Source traces '+((current.offset||0)+1).toLocaleString()+'–'+((current.offset||0)+current.count).toLocaleString()
 panel('Protect horizon picks',`
  <div class=pickRoute><span>Current</span><strong>${escapeText(origin)}</strong>
  <span>Destination</span><strong>${escapeText(destination)}</strong></div>
  <p>Switching clears these picks and resets local processing.</p>
  <div class=pickLedger>${layers.map(h=>'<div><span>'+escapeText(h.name)+'</span><b>'+h.size.toLocaleString()+(h.size===1?' pick':' picks')+'</b></div>').join('')}</div>
  <p id=pickAdvice role=status>Export all layers with picks, including hidden ones. Verify the CSV before leaving this window.</p>
  <div class=actions><button id=exportWindowPicks>Export all CSV</button>
  <button id=discardWindowPicks class=push>Discard and continue</button>
  <button id=stayWindow class=primary>Stay here</button></div>`)
 $('stayWindow').onclick=closeLab
 $('stayWindow').focus()
 $('exportWindowPicks').onclick=()=>{
  horizonCSV()
  $('pickAdvice').textContent=current.region?
   'Check horizons.csv before continuing. Trace numbers are local to this region. Reopen the same bounds and use Horizons → Import CSV.':
   'Check horizons.csv before continuing. Reopen these source traces and use Horizons → Import CSV.'
 }
 $('discardWindowPicks').onclick=()=>{
  if(!lab.open||D!==current)return
  $('discardWindowPicks').onclick=null
  proceed(true)
 }
}
function openInlineGroup(plan,i,line){
 if(i<0||i>=plan.pages)return
 const start=plan.boundary(i)
 const end=plan.boundary(i+1)
 let cursor
 if(D.inlineCount&&volume){
  // Use file order even when the displayed axes are sorted in reverse.
  const [origin,step]=D.options.axes.inline
  const row=i>plan.page?start/D.shape[1]:end/D.shape[1]-1
  cursor={line:line??origin+step*row,crossline:X[B],sample:Z}
 }
 changeSurveyWindow(start,D.options,end-start,cursor)
}
function toggleInlineWindow(){
 const plan=inlinePlan()
 if(!plan)return
 if(D.inlineCount)return changeSurveyWindow(D.offset,D.options)
 openInlineGroup(plan,plan.page)
}
function jump(dir=0){
 const plan=inlinePlan()
 if(plan&&D.inlineCount)return openInlineGroup(plan,plan.page+dir)
 let offset=dir?D.offset+dir*D.capacity:Math.round(+$('firstTrace').value)-1
 if(offset>=D.total)return say('Already at last window')
 changeSurveyWindow(Math.max(0,offset),{...D.options,mapping:D.mapping,mode:D.gridConfirmed?2:D.gatherOnly?1:0})
}
function failLoad(message){
 if(D?.preview&&previousData)loadData(previousData)
 else if(D?.preview)demo()
 say('Import stopped • '+message)
 $('status').prepend(document.createTextNode('Import failed. Showing previous survey. '+message+' '))
}
function setType(index){
 dtype=types[index];width=parseInt(dtype.match(/\d+/)[0])/8;custom=Math.min(241-width,custom);switchTab(tab)
}
// A line definition groups all shots. It is independent of the current trace filter.
function validShotLine(p){
 return Number.isInteger(p)&&p>=1&&p<=237&&(p+3<9||p>16)
}
function shotLineByte(d=D){
 const p=d.options?.shotLineByte
 return !d.shape&&!d.demo&&validShotLine(p)?p:0
}
function shotKey(shot,line){
 return line==null?shot:line+' / '+shot
}
function traceShotKey(j){
 const byte=shotLineByte()
 return shotKey(val(j,1),byte?raw(j,byte):null)
}
function buildShots(){
 groups=new Map()
 if(!D.shape&&!D.delta&&!D.preview)for(let j=0;j<D.count;j++){
  const k=traceShotKey(j)
  if(!groups.has(k))groups.set(k,[])
  groups.get(k).push(j)
 }
 shots=[...groups.keys()]
}
function applyShotGrouping(reset=false){
 const p=reset?0:num('shotLine')
 if(!reset&&!validShotLine(p))return warn('Choose a four-byte line word starting at byte 1–5 or 17–237, outside shot and channel bytes 9–16.')
 D.options={...D.options,shotLineByte:p}
 const origin=gatherOrigins.get(D)
 if(origin)origin.options.shotLineByte=p
 clearInterval(shotTimer);shotTimer=null;ruler=null
 buildShots()
 linkTrace(trace)
 closeLab()
 sectionType=2
 switchTab(1)
}
function shotCaption(){
 return shotLineByte()?'Line / shot · '+shots[S]:'Shot '+shots[S]
}
function gather(){
 let ids=groups.get(shots[S])||[]
 return order?ids.slice().sort((a,b)=>val(a,[0,5,2,13][order])-val(b,[0,5,2,13][order])):ids
}
function linkTrace(j){
 trace=j
 if(volume){A=Y.indexOf(val(j,20));B=X.indexOf(val(j,21))}
 if(shots.length)S=Math.max(0,shots.indexOf(traceShotKey(j)))
}
function peakCell(get,x,y,w,h,u,v){
 let x0=Math.floor(x*w/u),y0=Math.floor(y*h/v),x1=Math.floor((x+1)*w/u),y1=Math.floor((y+1)*h/v)
 let best=NaN,mag=-1
 for(let i=x0;i<x1;i++)for(let j=y0;j<y1;j++){
  let a=get(i,j)
  if(Math.abs(a)>mag){best=a;mag=Math.abs(a)}
 }
 return best
}
function drawSection(a,b,w,h,m,n,get,id,flat){
 let x0=Math.max(0,Math.floor(-a*m/w)),x1=Math.min(m,Math.ceil((W-a)*m/w))
 let y0=Math.max(0,Math.floor(-b*n/h)),y1=Math.min(n,Math.ceil((L-b)*n/h))
 if(x1<=x0||y1<=y0)return
 let u=x1-x0,v=y1-y0,rect=[a+w*x0/m,b+h*y0/n,w*u/m,h*v/n]
 let im=raster(u,v,(x,y)=>get(x+x0,y+y0),!$('structureKey').hidden)
 c.imageSmoothingEnabled=false;c.drawImage(im,...rect)
 if(overlayData){
  const mask=document.createElement('canvas'),mw=mask.width=im.width,mh=mask.height=im.height,ctx=mask.getContext('2d'),pixels=ctx.createImageData(mw,mh)
  for(let x=0;x<mw;x++)for(let y=0;y<mh;y++){
   let p=4*(y*mw+x),xx=x0+Math.floor(x*u/mw),yy=y0+Math.floor(y*v/mh),j=id(xx,yy)
   let value=-Infinity
   for(let i=xx;i<x0+Math.floor((x+1)*u/mw);i++)for(let k=yy;k<y0+Math.floor((y+1)*v/mh);k++){
    const score=overlayData[id(i,k)*D.n+(flat?Z:k)]
    if(Number.isFinite(score)&&score>value)value=score
   }
   if(value>=threshold)pixels.data.set([255,196,0,Math.round(255*opacity)],p)
  }
  ctx.putImageData(pixels,0,0);c.drawImage(mask,...rect)
 }

}
function measure(){
 if(stats)return
 stats=new Float64Array(D.count*4)
 for(let j=0;j<D.count;j++){
  let sum=0,max=0,valid=0,length=D.variable?val(j,16)||D.binaryN||D.n:D.n
  for(let i=0;i<length;i++){let x=D.values[j*D.n+i];if(!Number.isFinite(x))continue;sum+=x*x;max=Math.max(max,Math.abs(x));valid++}
  stats.set([valid?Math.sqrt(sum/valid):NaN,valid?max:NaN,+(valid===length&&!max),length-valid],4*j)
 }
}
function binKey(j){return val(j,20)+','+val(j,21)}
function attribute(j,i){
 if(i==23){
  if(D.su&&!D.mapping)return NaN
  if(!fold){fold=new Map();for(let k=0;k<D.count;k++){let key=binKey(k);fold.set(key,(fold.get(key)||0)+1)}}
  return fold.get(binKey(j))
 }
 if(i<=26){measure();return stats[4*j+i-24]}
 if(i===27)return D.shape?NaN:acquisitionVector(j).az??NaN
 let sx=val(j,11),sy=val(j,12),gx=val(j,13),gy=val(j,14)
 return i==28?Math.abs(val(j,5)):i==29?(sx+gx)/2:(sy+gy)/2
}
const lab=$('lab'),closeLab=()=>lab.close(),num=id=>Number($(id).value)
// Keep the title and validation messages in view while tables and forms scroll.
function windowFrame(dialog,title,html){
 dialog.style.removeProperty('width')
 center()
 dialog.classList.remove('expanded')
 dialog.setAttribute('aria-labelledby',dialog.id+'Title')
 dialog.innerHTML=`<div class=windowBar>
 <svg viewBox="0 0 24 20" aria-hidden="true"><path d="M0 10h4l2-5 3 13 4-16 3 12 2-4h6"/></svg>
 <h2 id="${dialog.id}Title"></h2>
 <button class=expandWindow aria-label="Maximize window" title="Maximize window"><i></i></button>
 <button class=close aria-label="Close" title="Close (Esc)">×</button></div>
 <div class=windowBody tabindex="-1">${html}</div>`+(dialog===lab?'<output role=alert id=warning></output>':'')
 const bar=dialog.firstElementChild,expand=bar.querySelector('.expandWindow')
 bar.querySelector('h2').textContent=title
 bar.querySelector('.close').onclick=()=>dialog.close()
 function center(){
  for(const k of ['margin','left','top','right','bottom'])dialog.style.removeProperty(k)
 }
 expand.onclick=()=>{
  center()
  const full=dialog.classList.toggle('expanded')
  expand.title=full?'Restore window':'Maximize window'
  expand.setAttribute('aria-label',expand.title)
 }
 bar.ondblclick=e=>{if(!e.target.closest('button'))expand.click()}
 let dx,dy
 bar.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button')||dialog.classList.contains('expanded')||innerWidth<=600)return
  const rect=dialog.getBoundingClientRect()
  dx=e.clientX-rect.left;dy=e.clientY-rect.top
  bar.setPointerCapture(e.pointerId)
 }
 bar.onpointermove=e=>{
  if(!bar.hasPointerCapture(e.pointerId))return
  Object.assign(dialog.style,{margin:'0',right:'auto',bottom:'auto',
   left:Math.max(0,Math.min(innerWidth-dialog.offsetWidth,e.clientX-dx))+'px',
   top:Math.max(0,Math.min(innerHeight-dialog.offsetHeight,e.clientY-dy))+'px'})
 }
 // Recenter when the content grows past the edge or the viewport shrinks.
 const fit=()=>{
  if(dialog.open&&dialog.style.top){
   const rect=dialog.getBoundingClientRect()
   if(rect.right>innerWidth+1||rect.bottom>innerHeight+1)center()
  }
 }
 dialog.stopFit?.()
 const observer=new ResizeObserver(fit)
 observer.observe(dialog)
 window.addEventListener('resize',fit)
 dialog.stopFit=()=>{observer.disconnect();window.removeEventListener('resize',fit)}
 dialog.onclose=()=>{if(!dialog.open)dialog.stopFit()}
 if(!dialog.open)dialog.showModal()
 dialog.querySelector('.windowBody').focus({preventScroll:true})
 dialog.scrollTop=0
}
function panel(title,html){
 windowFrame(lab,title,html)
}
function warn(msg){if(lab.open)$('warning').textContent=msg;else say(msg)}
function input(id,title,value='',step='any'){return '<label class=parameter>'+title+' <input type=number id="'+id+'" value="'+value+'" step="'+step+'"></label>'}
function choice(id,items,index=0){return '<select id="'+id+'">'+items.map((s,i)=>'<option value="'+i+'" '+(i==index?'selected':'')+'>'+s.replaceAll('<','&lt;')+'</option>').join('')+'</select>'}
function listFields(id,idx){
 return '<select id="'+id+'">'+[...D.shape?[20,21,16,24,25,26,31]:fields.keys(),-1].map(i=>'<option value="'+i+'" '+(i==idx?'selected':'')+'>'+(i==-1?'Trace number':fields[i][0])+'</option>').join('')+'</select>'
}
const metric=(j,k)=>k<0?j+1+(D.offset||0):val(j,k)
function queryPanel(){
 panel('Select traces',`<h3>Inclusive ranges</h3>
 <div class=rangeGrid><strong>Trace field</strong><strong>Minimum</strong><strong>Maximum</strong>
 ${[0,1,2].map(i=>listFields('q'+i,[-1,20,21][i])+'<input type=number step=any id=from'+i+' aria-label="Minimum '+(i+1)+'"><input type=number step=any id=to'+i+' aria-label="Maximum '+(i+1)+'">').join('')}</div>
 <p>Leave a bound blank to keep that end open.</p>
 <h3>Sort order</h3><div class=fields><label>Sort by ${listFields('sortBy',-1)}</label><label>Direction ${choice('direction',['Ascending','Descending'])}</label></div>
 <p>Selection applies to the trace table, survey map, All traces section, trace exports and QC. Gate maps use the full loaded grid.</p>
 <div id=hist></div><div class=actions><button onclick="distribution()">First field histogram</button><button class=push onclick="chooseAll()">Clear</button><button class=primary onclick="filterTraces()">Apply</button></div>`)
 for(let i=0;i<3;i++)$('q'+i).setAttribute('aria-label','Trace field '+(i+1))
}
function distribution(){
 let k=num('q0'),data=pool.map(j=>metric(j,k)).filter(Number.isFinite).sort((a,b)=>a-b)
 if(!data.length)return warn('No finite values')
 let low=data[0],high=data.at(-1),mean=data.reduce((a,b)=>a+b,0)/data.length,sd=Math.sqrt(data.reduce((s,x)=>s+(x-mean)**2,0)/data.length)
 let bins=new Array(32).fill(0)
 data.forEach(v=>bins[Math.min(31,Math.floor(32*(v-low)/(high-low||1)))]++)
 $('hist').innerHTML='<p>Range '+low+' to '+high+' · Mean '+mean.toPrecision(5)+' · SD '+sd.toPrecision(5)+' · '+new Set(data).size+' unique</p><canvas id=bars width=600 height=100></canvas>'
 let g=$('bars').getContext('2d');g.fillStyle='#52e2cc';bins.forEach((v,i)=>g.fillRect(i*18,100,16,-98*v/Math.max(...bins)))
}
function chooseAll(){usePool(Array.from({length:D.count},(_,j)=>j))}
function usePool(ids,label='',receiver=false){
 if(!ids.length)return warn('No matching traces')
 gatherSelection=label;receiverSelection=receiver
 if(receiver)linkTrace(ids[0])
 pool=ids;page=0;summary();closeLab()
 if(tab==4||tab==3)switchTab(tab);else{sectionType=3;switchTab(1)}
}
function filterTraces(){
 let cond=[0,1,2].map(i=>[num('q'+i),$('from'+i).value,$('to'+i).value])
 let ids=[],sort=num('sortBy'),sign=num('direction')?-1:1
 for(let j=0;j<D.count;j++)if(cond.every(([k,l,r])=>(!l||metric(j,k)>=+l)&&(!r||metric(j,k)<=+r)))ids.push(j)
 ids.sort((a,b)=>sign*(metric(a,sort)-metric(b,sort)));usePool(ids)
}
let issues,extraEvidence={},selectionCoverage,selectionGrid
const qcModes=new WeakMap()
function headerMode(d){
 if(d.demo)return 'Demo'
 if(d.shape)return 'Array'
 const sort=d.bin?new DataView(d.bin).getInt16(28,d.little):0
 return qcModes.get(d)||(d.gridConfirmed||(!d.gatherOnly&&sort===4&&volume)?'Stacked':'Acquisition')
}
function scopeNote(d,selection=true){
 const mode=headerMode(d)
 if(mode==='Demo')return 'Synthetic demonstration headers'
 if(mode==='Array')return 'Array axes · acquisition headers unavailable'
 return (mode==='Stacked'?'Stacked · checks CDP positions. Source, receiver, offset and channel checks excluded.':'Acquisition · checks source, receiver, offset and shot/channel headers.')+
  (shotLineByte(d)&&mode==='Acquisition'?' Shots grouped by signed line byte '+shotLineByte(d)+' and shot byte 9.':'')+
  (d.rev>=2?' '+layoutSummary(segyLayout(d)):'')+
  (d.options?.n?' Fixed record override '+d.options.n+' samples.':'')+
  (d.bin?' Binary sample count '+d.binaryN+'.':'')+
  (selection&&gatherSelection?' Selection filter: '+gatherSelection+'.':'')
}
function qc(){
 extraEvidence={}
 selectionGrid=null
 measure()
 issues={'Dead traces':[],'Non-finite samples':[],'Peak > 8× median nonzero peak':[]}
 let peaks=pool.map(j=>stats[j*4+1]).filter(Boolean).sort((a,b)=>a-b),med=peaks[Math.floor(peaks.length/2)]||0
 if(D.bin||D.su){
  issues['Binary / trace interval conflict']=pool.filter(intervalConflict)
  issues['Missing trace interval']=pool.filter(j=>!val(j,17))
  issues['Missing trace sample count']=pool.filter(j=>!val(j,16))
 }
 if(D.lengthConflicts)issues['Fixed trace length conflict']=pool.filter(j=>val(j,16)&&val(j,16)!=D.n)
 if(D.bins)issues['Repeated inline / crossline']=pool.filter(j=>attribute(j,23)>1)
 if(!D.shape)Object.assign(issues,{'Zero source XY':[],'Timing differs from first trace':[],'Repeated inline / crossline':[]})
 let bins=new Set()
 for(let j of pool){
  if(stats[j*4+2])issues['Dead traces'].push(j)
  if(stats[j*4+3])issues['Non-finite samples'].push(j)
  if(stats[j*4+1]>8*med)issues['Peak > 8× median nonzero peak'].push(j)
  if(!D.shape){
   if(!val(j,11)&&!val(j,12))issues['Zero source XY'].push(j)
   if(traceStart(j)!=traceStart(0)||traceStep(j)!=traceStep(0))issues['Timing differs from first trace'].push(j)
   if(!D.su||D.mapping){bins.add(binKey(j));if(attribute(j,23)>1)issues['Repeated inline / crossline'].push(j)}
  }
 }
 if(headerMode(D)==='Stacked')delete issues['Zero source XY']
 const review=new SurveyReview(D,pool.length)
 for(const j of pool)review.add(D,j,j)
 Object.assign(issues,review.finish())
 selectionCoverage=review.coverage
 if(!D.shape&&bins.size===1&&bins.has('0,0'))issues['Repeated inline / crossline']=[]
 let gaps=volume?G.reduce((a,j)=>a+(j<0),0):null
 panel('Survey QC',`<p id=surveyName></p>
 <button class=primary onclick="closeLab();signalReview()">Signal diagnostics · All loaded traces</button> ${recordAction()}
 ${D.shape||D.demo?'':'<label>Header checks <select id=headerMode><option>Acquisition</option><option>Stacked</option></select></label><p>'+escapeText(scopeNote(D))+'</p>'}
 ${(D.source&&isWindow()||regionSources.has(D))?'<button class=primary onclick="scanEntireFile()">Scan entire file</button>':''}
<p>${D.region?'Region · local IDs':isWindow()?'Window only':'Loaded dataset'} · Original samples · ${pool.length} selected of ${D.count} loaded traces · median nonzero peak ${med.toPrecision(5)}${gaps==null?'':' · '+gaps+' empty bins in observed full grid'}</p>
 ${headerMode(D)==='Acquisition'?'<button onclick="shotReview()">Shot gather QC</button><button id=sectorQC onclick="sectorPanel()">Offset &amp; azimuth</button><button onclick="spsReview()">SPS geometry review</button>':''}
 ${D.format==='ZGY'?'<button onclick="surveyPanel()">Grid footprint</button>':''}
 ${selectionCoverage?.render()||''}
 <h3>Screening results</h3><table class=screening>${Object.entries(issues).map(([key,v],i)=>'<tr><th>'+key+'</th><td>'+v.length+'</td><td><button '+(!v.length?'disabled':'')+' onclick="usePool(Object.values(issues)['+i+'])">Inspect</button></td></tr>').join('')}</table>
 <p>Flags are screening checks. Repeated bins use the entire loaded window and can be expected in prestack data. Empty bins exclude wholly absent lines.</p>
 <div class=row><button onclick="reviewGate()">Sample gate & planned grid</button><button onclick="surveyLocation()">Earth map</button></div><div id=extraStats></div>
 <details><summary>Client report · printable HTML</summary>
 <div class=row><label>Client <input id=clientName></label><label>Project <input id=projectName></label><label>Reviewer <input id=reviewer></label></div>
 <label>Review notes and agreed criteria<textarea id=reviewNotes rows=4 style="width:100%"></textarea></label>
 <button class=primary onclick="clientReport()">Download client report</button>
 <p>Open the downloaded file and print to PDF. Save the QC CSV alongside it.</p></details><details><summary>Screening criteria</summary><p>${criteria}</p></details>
 <div class=row><button onclick="report()">CSV report</button><button onclick="window.print()">Print / PDF</button><button onclick="chooseAll()">All traces</button></div>`)
 $('surveyName').textContent=D.name
 if($('headerMode')){
  $('headerMode').value=headerMode(D)
  $('headerMode').onchange=e=>{
   const saved=['clientName','projectName','reviewer','reviewNotes'].map(id=>[id,$(id).value])
   const prior=extraEvidence,grid=selectionGrid,area=$('extraStats')
   qcModes.set(D,e.target.value);qc()
   saved.forEach(([id,v])=>$(id).value=v)
   extraEvidence=prior;selectionGrid=grid
   $('extraStats').replaceWith(area)
  }
 }
}
function report(){
 const scope=D.region?'Region (source IDs)':isWindow()?'Window only':'Loaded dataset'
 const selected=csvText(compactIds(pool.map(sourceId)))
 const total=D.layout?D.layout.dims[0]*D.layout.dims[1]:D.sourceTotal||D.total||D.count
 const rows=['Check,Count,Trace numbers,Scope,First loaded trace,Loaded,Selected,Total in dataset,Effective interval ms,Override us,Source,Selected IDs in order,Mapping,Criteria,Additional checks,Header checks,ZGY coverage']
 for(const [check,ids] of Object.entries(issues)){
  rows.push([check,ids.length,'"'+ids.map(sourceId).join(' ')+'"',scope,sourceId(0),D.count,pool.length,total,D.dt||'',D.options?.interval||'',csvText(D.name),selected,csvText(JSON.stringify(D.mapping||[])),csvText(criteria),csvText(JSON.stringify(extraEvidence)),csvText(scopeNote(D)),csvText(selectionCoverage?.summary()||'')].join(','))
 }
 download(new Blob([rows.join('\n')],{type:'text/csv'}),'QC.csv')
}
// Keep the original file out of project snapshots and portable caches.
const recordSources=new WeakMap()
function recordAction(){
 return D.bin&&!D.preview?'<button id=recordCheck onclick="recordReview()">Review record lengths</button>':''
}
function recordLimit(d){
 const file=recordSources.get(d)
 if(!file||!d.bin)return 'Exact copy requires a complete original SEG-Y file. Verify regenerated exports separately.'

 const {little,n,start,stride,count,rev,fmt}=d
 const limit=128*1024*1024
 const bin=new DataView(d.bin)
 const u=p=>bin.getUint16(p-3201,little)
 return d.variable||d.sourceIds||d.offset||count!==d.total?'Reopen the complete original fixed-record SEG-Y file. Windows, extracts and caches are excluded.':
  file.size>limit||count>100000?'Use a complete file up to 128 MiB and 100,000 traces.':
  ![0,1].includes(rev)||u(3501)!==rev*256||
  rev===1&&(u(3503)!==1||u(3505)!==0)||start!==3600||file.size!==start+count*stride||u(3221)!==n||u(3225)!==fmt||
  stride!==240+n*({1:4,2:4,3:2,5:4,8:1}[fmt]||0)?
  'Requires SEG-Y revision 0 or fixed revision 1, a 3,600-byte file header, original format 1, 2, 3, 5 or 8 and matching binary count and record size.':''
}
async function recordReview(){
 const d=D,file=recordSources.get(d),reason=recordLimit(d)
 if(reason)return warn(reason)
 const {little,n,start,stride,count,rev,fmt}=d
 const group=headerMode(d),stacked=group==='Stacked'
 panel('SEG-Y · Record lengths','<div id=recordScan role=status>Reading original trace headers…</div>')
 const scan=$('recordScan')
 const active=()=>lab.open&&D===d&&scan.isConnected
 const records=[],groups=new Map()
 let conflicts=0,missing=0,angular=0
 const batch=Math.max(1,Math.floor(4194304/stride))
 try{
  for(let first=0;first<count;first+=batch){
   const end=Math.min(count,first+batch)
   const view=new DataView(await file.slice(start+first*stride,start+end*stride).arrayBuffer())
   if(!active())return
   for(let j=first;j<end;j++){
    const p=(j-first)*stride
    const i16=b=>view.getInt16(p+b-1,little)
    const ns=view.getUint16(p+114,little),units=i16(89),scale=i16(71)
    const xy=(stacked?(rev?[181,185]:[]):[73,77,81,85]).map(b=>view.getInt32(p+b-1,little))
    const degrees=units===2||units===3
    const invalid=degrees&&xy.some((x,i)=>Math.abs(x*scalar(scale))>(i%2?90:180)*(units===2?3600:1))
    const key=ns+' / '+units
    groups.set(key,(groups.get(key)||0)+1)
    if(!ns)missing++
    else if(ns!==n)conflicts++
    if(invalid)angular++
    records.push({trace:j+1,byteOffset:start+j*stride+114,ns,units,scale,xy,invalid})
   }
   scan.textContent='Read '+end+' of '+count+' records'
  }
 }catch(e){if(active())warn('Cannot read the original. Reopen the file.');return}
 const changes=conflicts+missing
 const label=stacked?(rev?'CDP':'Unavailable'):'Source / receiver'
 panel('SEG-Y · Record lengths',`<div id=recordDesk>
 <div class=rcTitle><b>${escapeText(file.name)}</b> · Rev ${rev} · Format ${fmt} · ${little?'Little':'Big'} endian · ${stride} bytes/record · ${group}</div>
 <div class=rcStats>File traces <b>${count}</b> Binary count <b>${n}</b> Conflicts <b>${conflicts}</b> Missing <b>${missing}</b> Angular flags <b>${angular}</b></div>
 <div class=row><label>Show <select id=rcFilter><option>All records</option><option>Count changes</option><option>Angular flags</option></select></label>
 <label>Samples / unit code <select id=rcGroup><option value="">All groups</option></select></label>
 <span class=push id=rcRange></span><button id=rcPrev>Previous</button><button id=rcNext>Next</button></div>
 <div id=rcSplit><div id=rcList><table><thead><tr><th>Trace</th><th>Byte offset</th><th>Samples</th><th>Units</th><th>Finding</th></tr></thead><tbody id=rcRows></tbody></table></div>
 <div id=rcInspector><div class=row><b id=rcTrace></b><button class=push id=rcOpen>Open trace</button></div><div id=rcDetail></div></div></div>
 <p>Offsets start at zero. Trace bytes 115–116 hold the unsigned sample count. Angular checks use the declared units and scalar. No coordinates are changed.</p>
 <div id=rcPlan><b>${changes?'Copy plan · '+changes+' count words → '+n+' samples':'All count words match the binary header'}</b>
 <p>Entire original file, including hidden rows. Filters, session edits and processing are excluded. Verify record boundaries independently before changing counts.</p>
 <div class=row><label><input type=checkbox id=rcConfirm ${changes?'':'disabled'}>I verified the ${n}-sample layout</label>
 <button class=push id=rcReport>Review JSON</button><button class=primary id=rcSave disabled>Save SEG-Y copy</button></div></div></div>`)
 const desk=$('recordDesk'),valid=()=>lab.open&&desk.isConnected&&D===d
 const word=x=>[x>>8,x&255]
 const hex=x=>(little?word(x).reverse():word(x)).map(b=>b.toString(16).padStart(2,'0')).join(' ').toUpperCase()
 let filtered,page=0,selected
 function inspect(r){
  selected=r
  $('rcOpen').disabled=!r
  $('rcTrace').textContent=r?'Trace '+r.trace:'No matches'
  for(const row of $('rcRows').rows)row.classList.toggle('current',+row.dataset.id===r?.trace)
  if(!r){$('rcDetail').replaceChildren();return}
  const unit=['Unknown','Length','Arc seconds','Degrees','DMS'][r.units]||'Unknown'
  const xy=r.xy.map(x=>Number((x*scalar(r.scale)).toPrecision(12)))
  const pairs=stacked?[['CDP XY',xy.join(', ')||'Unavailable']]:[['Source XY',xy.slice(0,2).join(', ')],['Receiver XY',xy.slice(2).join(', ')]]
  $('rcDetail').innerHTML=[['Original',r.ns+' · '+hex(r.ns)],['Copy',n+' · '+hex(n)],['Unit code',r.units+' · '+unit],['Scalar',r.scale],...pairs,['Angular QC',!xy.length||![2,3].includes(r.units)?'Not assessed':r.invalid?'Outside range':'Within range']].map(([k,v])=>'<span>'+k+'</span><b>'+v+'</b>').join('')
 }
 function render(){
  const list=$('rcRows')
  list.replaceChildren()
  for(const r of filtered.slice(page,page+50)){
   const row=list.insertRow()
   row.dataset.id=r.trace
   row.insertCell().innerHTML='<button>'+r.trace+'</button>'
   const finding=[!r.ns?'Missing':r.ns!==n?'Conflict':'',r.invalid?'Angular':''].filter(Boolean).join(' · ')
   for(const value of [r.byteOffset,r.ns,r.units,finding||'—'])row.insertCell().textContent=value
   row.onclick=()=>inspect(r)
  }
  $('rcRange').textContent=filtered.length?(page+1)+'–'+Math.min(page+50,filtered.length)+' of '+filtered.length:'No matches'
  $('rcPrev').disabled=!page;$('rcNext').disabled=page+50>=filtered.length
  $('rcList').scrollTop=0
  inspect(filtered[page])
 }
 function filter(){
  const mode=$('rcFilter').selectedIndex,key=$('rcGroup').value
  filtered=records.filter(r=>(!key||r.ns+' / '+r.units===key)&&(!mode||(mode===1?r.ns!==n:r.invalid)))
  page=0;render()
 }
 for(const [key,num] of groups)$('rcGroup').add(new Option(key+' ('+num+')',key))
 $('rcFilter').onchange=$('rcGroup').onchange=filter
 $('rcPrev').onclick=()=>{page-=50;render()}
 $('rcNext').onclick=()=>{page+=50;render()}
 $('rcOpen').onclick=()=>{if(valid()&&selected){closeLab();linkTrace(selected.trace-1);switchTab(5)}}
 $('rcConfirm').onchange=()=>{$('rcSave').disabled=!changes||!$('rcConfirm').checked}
 $('rcReport').onclick=()=>{
  const report={schema:'seis3d.record-review.v1',source:file.name,bytes:file.size,rev,fmt,little,start,stride,count,binarySamples:n,
   conflicts,missing,angular,mode:group,xyRaw:label,offsetBase:0,traceBytes:[115,116],plan:'Set all differing counts to binarySamples',records}
  download(new Blob([JSON.stringify(report)],{type:'application/json'}),'record-review.json')
 }
 $('rcSave').onclick=async()=>{
  if(!valid()||!changes||!$('rcConfirm').checked)return
  $('rcSave').disabled=$('rcConfirm').disabled=true
  try{
   const data=await file.arrayBuffer()
   if(!valid())return
   const view=new DataView(data)
   if(data.byteLength!==file.size||view.getUint16(3220,little)!==n)throw Error()
   for(const r of records)if(r.ns!==n){
    if(view.getUint16(r.byteOffset,little)!==r.ns)throw Error()
    view.setUint16(r.byteOffset,n,little)
   }
   download(new Blob([data]),file.name.replace(/\.(segy|sgy)$/i,'')+'-counts.sgy')
   warn('Download requested. Reopen the copy to verify the counts. The source remains unchanged.')
  }catch(e){if(valid())warn('Copy cancelled. Reopen the original and confirm its layout.')}
  finally{if(valid()){$('rcConfirm').disabled=false;$('rcConfirm').checked=false}}
 }
 filter()
}
// Original headers for net changes, independent of the bounded undo stack.
// Only explicit recovery captures persist net edits. Keep handles and journal out of pins and caches.
const headerJournals=new WeakMap()
function headerLocks(){
 const m=lineMapping()
 const ranges=[[1,36,'Trace identity and grouping'],[37,90,'Survey geometry'],[91,118,'Timing and sampling'],
  [157,180,'Acquisition time, weighting and channels'],[181,200,'CDP, grid and shot geometry'],[215,216,'Time scalar'],[231,232,'Source measurement unit']]
 for(const [start,label] of [[fields[20][1],'Inline'],[fields[21][1],'Crossline'],[shotLineByte(),'Shot line'],[m?.line,'2D line'],[m?.position,'2D position']]){
  if(start)ranges.unshift([start,start+3,label])
 }
 if(D.su)ranges.unshift([181,240,'SU extension omitted by SEG-Y export'])
 if(D.rev>=2)ranges.unshift([233,240,'Revision 2 extension metadata'])
 return ranges
}
function editPanel(){
 if(D.shape||D.preview||!D.headers?.length)return say('Load trace headers before editing.')
 const d=D,locks=headerLocks(),reason=recordLimit(d)
 const journal=headerJournals.get(d)
 const endian=d.little?'Little endian':'Big endian'
 panel('Trace header editor',`<div id=wordDesk>
 <div class=row><b>${escapeText(d.name)}</b> · <span>${pool.length.toLocaleString()} of ${D.count.toLocaleString()} traces selected</span> · ${endian}
 <span class=push></span>${recordAction()}</div>
 <div class=wordTools>
 ${input('byte','Start byte',custom,1)}
 <label>Type ${choice('typ',types,types.indexOf(dtype))}</label>
 ${input('mult','Display scale',factor)}
 ${input('replacement','New raw value')}</div>
 <div class=row><select id=wordPreset aria-label="Standard trace word"><option value="">Custom word</option></select><button onclick="defineField()">Show field</button><button onclick="saveTemplate()">Save template</button><button id=wordTemplate>Load template</button>
 <button class=push id=wordUndo ${undo.length?'':'disabled'}>Undo edit (${undo.length})</button>
 <button class=primary id=wordApply disabled>Apply to selection</button></div>
 <div class=wordBand aria-hidden=true></div>
 <div class=wordTicks aria-hidden=true><span>1</span><span>40</span><span>80</span><span>120</span><span>160</span><span>200</span><span>240</span></div>
 <div class=row><b id=wordSpan></b><span id=wordNote role=status></span></div>
 <div id=wordTable><table><thead><tr><th>Source trace</th><th>Current bytes</th><th>Raw</th><th>Scaled</th><th>Proposed bytes</th><th>Stored value</th></tr></thead><tbody id=wordRows></tbody></table></div>
 <div class=row><span>Hex in file order · Scale affects display only</span><span class=push id=wordPage></span><button id=wordBack>Previous</button><button id=wordNext>Next</button></div>
 <div id=wordCopy><div class=row><b id=wordState></b><button class=push id=wordRecovery onclick="recoveryPanel()">Project recovery…</button><button id=wordSave disabled>Save edited copy</button></div>
 <small id=wordScope></small></div></div>`)
 const $w=id=>$('word'+id)
 const presets=[
  [9,'Shot','Int32'],[21,'CDP','Int32'],[37,'Offset','Int32'],[71,'Coordinate scalar'],
  [109,'Delay'],[115,'Samples','Uint16'],[117,'Interval','Uint16'],[119,'Gain type'],
  [121,'Instrument gain constant'],[123,'Initial instrument gain'],[125,'Correlated'],
  [127,'Sweep start Hz'],[129,'Sweep end Hz'],[131,'Sweep length ms'],[141,'Alias filter Hz'],
  [145,'Notch filter Hz'],[149,'Low cut Hz'],[151,'High cut Hz']
 ]
 for(const [p,name] of presets)$w('Preset').add(new Option(p+' · '+name,p))
 $w('Preset').onchange=()=>{
  const preset=presets.find(([p])=>p===+$w('Preset').value)
  if(!preset)return $('byte').focus()
  $('byte').value=preset[0];$('typ').value=types.indexOf(preset[2]||'Int16')
  $('mult').value=1;$('replacement').value=''
  refreshWord()
 }
 const band=$('wordDesk').querySelector('.wordBand')
 const locked=(p,w)=>locks.find(([a,b])=>p<=b&&p+w>a)
 for(let p=1;p<=240;p++){
  const cell=document.createElement('i')
  const lock=locked(p,1)
  if(lock)cell.className='locked'
  cell.title='Byte '+p+' · '+(lock?lock[2]+' (read only)':'Select start byte')
  cell.onclick=()=>{$('byte').value=p;$('replacement').value='';refreshWord()}
  band.append(cell)
 }
 let offset=0
 const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(' ').toUpperCase()
 function refreshWord(){
  const list=$w('Rows')
  list.replaceChildren()
  $w('Apply').disabled=true
  $w('Span').textContent=''
  $w('Preset').value=''
  for(const cell of band.children)cell.classList.remove('target')
  const end=Math.min(pool.length,offset+50)
  $w('Page').textContent=(offset+1)+'–'+end+' of '+pool.length
  $w('Back').disabled=!offset;$w('Next').disabled=end>=pool.length
  try{
   const [p,t,w,f]=definition(),guard=locked(p,w)
   if(presets.some(([start,,type])=>p===start&&t===(type||'Int16')))$w('Preset').value=p
   for(let k=p-1;k<p+w-1;k++)band.children[k].classList.add('target')
   $w('Span').textContent='Bytes '+p+'–'+(p+w-1)
   let plan
   try{
    plan=headerProposal()
    $w('Note').textContent='Pending · '+pool.length+' traces · '+(plan.stored!==plan.v?'Rounded to '+plan.stored:'Review before applying')
    $w('Apply').disabled=false
   }catch(e){$w('Note').textContent=e.message}
   for(const j of pool.slice(offset,end)){
    const a=j*240+p-1,x=H['get'+t](a,d.little)
    const tr=list.insertRow()
    for(const value of [sourceId(j),hex(d.headers.subarray(a,a+w)),x,x*f,plan?hex(plan.bytes):'—',plan?plan.stored:'—'])tr.insertCell().textContent=value
   }
   $w('Span').classList.toggle('blocked',!!guard)
  }catch(e){$w('Note').textContent=e.message}
  $w('Table').scrollTop=0
  $w('Recovery').disabled=!!reason||!!$('replacement').value||$('replacement').validity.badInput
  $w('Save').disabled=!!reason||!journal?.size||!!$('replacement').value||$('replacement').validity.badInput
 }
 for(const id of ['byte','typ','mult','replacement'])$(id).oninput=refreshWord
 $w('Template').onclick=()=>{useTemplate();refreshWord()}
 $w('Back').onclick=()=>{offset-=50;refreshWord()}
 $w('Next').onclick=()=>{offset+=50;refreshWord()}
 $w('Apply').onclick=editValues
 $w('Undo').onclick=undoEdit
 $w('State').textContent=reason?'Session editing only':(journal?.size||0)+' changed traces · Full-file copy'
 $w('Scope').textContent=reason||'Includes all applied header edits, even outside the filter. Original samples and file order are preserved. Existing count conflicts remain. Apply or clear pending input first.'
 $w('Save').onclick=async()=>{
  const desk=$('wordDesk'),save=$w('Save')
  const active=()=>desk.isConnected&&lab.open&&D===d
  if(!journal?.size||reason||save.disabled)return
  for(const node of desk.querySelectorAll('input,select,button'))node.disabled=true
  try{
   const file=recordSources.get(d),data=new Uint8Array(await file.arrayBuffer())
   if(!active())return
   if(file.size!==data.length)throw Error('Source size changed. Reopen the file.')
   for(const [j,original] of journal){
    const at=d.start+j*d.stride
    for(let k=0;k<240;k++){
     if(data[at+k]!==original[k])throw Error('Original header changed on trace '+(j+1)+'. Reopen the source.')
     const x=d.headers[j*240+k]
     if(x===original[k])continue
     if(locked(k+1,1))throw Error('An edited word is now protected. Review the active geometry mapping.')
     data[at+k]=x
    }
   }
   download(new Blob([data]),file.name.replace(/\.(segy|sgy)$/i,'')+'-edited.sgy')
   warn('Copy requested. Verify it independently before use.')
  }catch(e){if(active())warn(e.message)}
  finally{
   if(active()){
    for(const node of desk.querySelectorAll('input,select,button'))node.disabled=false
    $w('Undo').disabled=!undo.length
    refreshWord()
   }
  }
 }
 refreshWord()
}
function definition(){
 const p=num('byte'),t=types[num('typ')],f=num('mult')
 if(!t||!Number.isFinite(f)||!f)throw Error('Choose a type and a finite nonzero display scale.')
 const w=parseInt(t.match(/\d+/)[0])/8
 if(!Number.isInteger(p)||p<1||p+w>241)throw Error('Keep the complete field within bytes 1–240.')
 return [p,t,w,f]
}
function defineField(){
 try{[custom,dtype,width,factor]=definition();field=22;closeLab();switchTab(3)}catch(e){warn(e.message)}
}
function saveTemplate(){try{localStorage.setItem('Seis3D-field',JSON.stringify(definition()));warn('Saved in this browser')}catch(e){warn(e.message)}}
function useTemplate(){let v=JSON.parse(localStorage.getItem('Seis3D-field'));if(!v)return warn('No saved template');$('byte').value=v[0];$('typ').value=types.indexOf(v[1]);$('mult').value=v[3]}
function headerProposal(){
 const [p,t,w]=definition()
 const lock=headerLocks().find(([a,b])=>p<=b&&p+w>a)
 if(lock)throw Error('Read only · '+lock[2]+' ('+lock[0]+'–'+lock[1]+')')
 const v=$('replacement').valueAsNumber
 if(!Number.isFinite(v))throw Error('Enter a finite raw value to preview changes.')
 const bytes=new Uint8Array(w),test=new DataView(bytes.buffer)
 test['set'+t](0,v,D.little)
 const stored=test['get'+t](0,D.little)
 if(!Number.isFinite(stored)||(!t.startsWith('Float')&&stored!==v))throw Error('Value outside field range or not an integer.')
 return {p,w,bytes,v,stored}
}
function trackHeader(j){
 const journal=headerJournals.get(D),old=journal?.get(j)
 if(old&&old.every((x,k)=>x===D.headers[j*240+k]))journal.delete(j)
}
function editValues(){
 try{
  const {p,w,bytes}=headerProposal()
  const ids=pool.filter(j=>bytes.some((x,k)=>D.headers[j*240+p-1+k]!==x))
  if(!ids.length)return warn('All selected values already match.')
  const data=new Uint8Array(ids.length*w)
  if(!recordLimit(D)&&!headerJournals.has(D))headerJournals.set(D,new Map())
  const journal=headerJournals.get(D)
  ids.forEach((j,k)=>{
   const a=j*240+p-1
   if(journal&&!journal.has(j))journal.set(j,D.headers.slice(j*240,j*240+240))
   data.set(D.headers.subarray(a,a+w),k*w)
   D.headers.set(bytes,a);trackHeader(j)
  })
  surveyLocations.delete(D)
  undo.push({p,w,data,ids});if(undo.length>8)undo.shift()
  ;[custom,dtype,width,factor]=definition()
  field=22;switchTab(3);editPanel()
  warn('Applied to '+ids.length+' traces. Undo is available for the last eight edits.')
 }catch(e){warn(e.message)}
}
function undoEdit(){
 const op=undo.at(-1)
 if(!op)return warn('No edits to undo')
 if(op.recovery)return undoRecovery(op.recovery)
 if(headerLocks().some(([a,b])=>op.p<=b&&op.p+op.w>a))return warn('Restore the earlier header mapping before undoing this edit.')
 undo.pop()
 surveyLocations.delete(D)
 const journal=headerJournals.get(D)
 op.ids.forEach((j,k)=>{
  if(journal&&!journal.has(j))journal.set(j,D.headers.slice(j*240,j*240+240))
  D.headers.set(op.data.subarray(k*op.w,(k+1)*op.w),j*240+op.p-1)
  trackHeader(j)
 })
 if(shotLineByte()){buildShots();linkTrace(trace)}
 closeLab();switchTab(3)
}
// Radix-2 transform shared by trace processing and spectrum views
function fft(r,i,inverse=false){
 const n=r.length
 for(let a=1,b=0;a<n;a++){
  let mask=n>>1;while(b&mask){b^=mask;mask>>=1}b|=mask
  if(a<b){[r[a],r[b]]=[r[b],r[a]];[i[a],i[b]]=[i[b],i[a]]}
 }
 for(let len=2;len<=n;len*=2){
  const angle=(inverse?2:-2)*Math.PI/len,cs=Math.cos(angle),sn=Math.sin(angle)
  for(let p=0;p<n;p+=len){
   let x=1,y=0
   for(let k=p;k<p+len/2;k++){
    const j=k+len/2,u=x*r[j]-y*i[j],v=x*i[j]+y*r[j]
    r[j]=r[k]-u;i[j]=i[k]-v;r[k]+=u;i[k]+=v
    const z=x*cs-y*sn;y=x*sn+y*cs;x=z
   }
  }
 }
 if(inverse)for(let j=0;j<n;j++){r[j]/=n;i[j]/=n}
}
const attributeNames=['Amplitude','Derivative','Integral','Hilbert','Envelope','Instantaneous phase °','Instantaneous frequency Hz',
 'Window RMS','Mean absolute amplitude','Window energy','Amplitude standard deviation','3D semblance','Spectral amplitude · Hann','Spectral phase · Hann (°)',
 'Inline slope (samples/bin)','Crossline slope (samples/bin)','RMS AGC','2D line semblance','3D discontinuity','2D discontinuity']
let processLabel='',spatialResult=false
// Keep the method with layer B across A/B toggles. Do not retain worker arrays or file handles.
const resultMethods=new WeakMap()
// Keep the packed mask out of JSON and release it with its layer.
const gateFlags=new WeakMap()
function recordResult(selected,opt,dt,engine,threshold){
 const parameters={}
 for(const key of ['radius','lag','bin','hz','requestedHz','binSpacingHz','minValid','minBins','gainLimit','agc','dc','rms','timeGain','low','high','notch','band','taper','phase']){
  if(opt[key]!==undefined)parameters[key]=opt[key]
 }
 if(selected<7)parameters.intervalMs=opt.intervalKnown?dt:null
 if(opt.batch)parameters.batch=opt.batch
 if(opt.gateQC)parameters.gateQC=opt.gateQC
 if(opt.rmsChecks)parameters.rmsChecks=opt.rmsChecks
 if(opt.gainQC)parameters.gainQC=opt.gainQC
 if(opt.slopeQC){
  parameters.slopeQC=opt.slopeQC
  parameters.axis=selected===14?'increasing inline':'increasing crossline'
  parameters.estimator='Minimum of two Pearson correlations, parabolic peak, samples per bin'
  parameters.minimumCorrelation=.65
  parameters.ambiguityTolerance=.01
  parameters.minimumCurvature=1e-6
 }
 if(opt.spectralQC){
  parameters.spectralQC=opt.spectralQC
  parameters.window='Symmetric Hann'
  parameters.samples=2*opt.radius+1
  parameters.intervalMs=traceStep(0)
  parameters.spanMs=2*opt.radius*parameters.intervalMs
  if(selected===13){
   parameters.phaseConvention='Cosine phase at gate center, negative Fourier sign, degrees'
   parameters.minimumMagnitude='Strictly above 0.001 times the Hann-weighted sum of absolute amplitudes'
  }
 }
 if(selected===7)parameters.requestedEngine=opt.webgpu?'WebGPU':'CPU'
 if(selected>=3&&selected<=6){
  parameters.fft='Independent finite runs, zero padded to next power of two'
  if(selected>=5){
   parameters.phaseFloorPercent=opt.phaseFloor
   parameters.minimumEnvelope='Above both run-relative floor and 1e-10 times peak absolute input'
   if(selected===6)parameters.derivative='Centered mean of two wrapped increments, excluding steps within 1e-7 rad of pi'
  }
 }
 if(opt.gate)parameters.gate=opt.gate
 if(opt.grid||opt.line){
  parameters.aperture=opt.line?(volume?'1 × 3 inline':'3 ordered traces'):
   selected===14?'3 × 1':'3 × 3'
  if(selected===15)parameters.aperture='1 × 3 crossline slope'
  parameters.extraInlines=opt.margins?.rows.length||0
  if(D.inlineCount&&(selected===11||selected===18||selected===14)){
   const plan=inlineMargins(D)
   if(plan){
    parameters.adjacentInlines=plan.rows.map(marginLabel)
    parameters.usedInlines=opt.margins?parameters.adjacentInlines.slice():[]
   }
  }
 }
 const vertical=D.depthStep?{unit:'m',step:D.depthStep,origin:D.depthOrigin??0}:
  D.dt?{unit:'ms',step:D.dt,origin:originTime}:{unit:'sample',step:1,origin:0}
 const grid=volume?{inline:[Y[0],Y.at(-1),Y.length],crossline:[X[0],X.at(-1),X.length]}:null
 const unit=selected===5?'degrees':selected===6?'Hz':selected<7?'processed units':({9:'amplitude squared',11:'unitless',13:'degrees',
  14:'samples/bin',15:'samples/bin',16:'unitless',17:'unitless',18:'unitless',19:'unitless'})[selected]||'amplitude'
 resultMethods.set(backup,{method:attributeNames[selected],unit,parameters,engine,threshold,
  scope:{traces:D.count,samplesPerTrace:D.n,vertical,grid,firstSourceTrace:sourceId(0),lastSourceTrace:sourceId(D.count-1)}})
}
// Two exact passes with bounded work per event-loop turn, no volume copy.
async function resultDistribution(values,n,threshold,progress,slopeLimit=null){
 let below=0,over=0
 const bins=Array(64).fill(0)
 let valid=0,emptyTraces=0,hasData=false,above=0,min=Infinity,max=-Infinity,mean=0,m2=0,power=0
 for(let pass=0;pass<2;pass++){
  for(let start=0;start<values.length;start+=524288){
   if(!progress((pass+start/values.length)/2))return null
   const end=Math.min(values.length,start+524288)
   for(let i=start;i<end;i++){
    const v=values[i]
    if(pass){
     if(Number.isFinite(v))bins[max===min?0:Math.min(63,Math.floor((v-min)/(max-min)*64))]++
     continue
    }
    if(Number.isFinite(v)){
     hasData=true
     if(Math.abs(v)>threshold)above++
     if(slopeLimit!==null){
      if(v < -slopeLimit)below++
      if(v > slopeLimit)over++
     }
     min=Math.min(min,v);max=Math.max(max,v)
     const delta=v-mean
     valid++;mean+=delta/valid
     m2+=delta*(v-mean);power+=v*v
    }
    if((i+1)%n===0){
     if(!hasData)emptyTraces++
     hasData=false
    }
   }
   if(end<values.length)await new Promise(resolve=>setTimeout(resolve,0))
  }
  if(!valid)break
 }
 return {total:values.length,valid,missing:values.length-valid,emptyTraces,above,
  ...(slopeLimit===null?{}:{outsideSlopeScale:{below,over,limit:slopeLimit}}),
  min:valid?min:null,max:valid?max:null,mean:valid?mean:null,
  rms:valid?Math.sqrt(power/valid):null,stdDev:valid?Math.sqrt(m2/valid):null,bins}
}
// Use native sampling only. A display velocity cannot establish true dip.
function slopeVertical(method,samples){
 const {unit,step}=method.scope.vertical
 return ['ms','m'].includes(unit)&&step>0?+(samples*step).toPrecision(6)+' '+unit+'/bin':''
}
// Describe only an active, unmixed structural raster. The processing threshold
// is independent of the displayed range and stays in the result record.
function structuralDisplay(){
 if(!structureScale())return null
 const fixed=$('fixedStructure').checked
 const {colors:palette,min,max}=attributeScale()
 const method=resultMethods.get(processed)
 const slope=fixed&&method?.unit==='samples/bin'
 const vertical=slope&&method.scope.vertical
 const colors=fixed?palette.slice():ramps[$('palette').selectedIndex].slice()
 if(!fixed&&$('flip').checked)colors.reverse()
 return {mode:fixed?'fixed':'amplitude',range:fixed?[min,max]:[-limit,limit],
  ...(slope?{unit:method.unit,axis:method.parameters.axis,zero:0,
   rangeSource:+$('slopeRange').value?'user':'search limit',
   ...(slopeVertical(method,max)?{verticalRange:[min*vertical.step,max*vertical.step],verticalUnit:vertical.unit+'/bin'}:{})}:{}),
  colors,entries:1024,interpolation:'linear RGB, nearest entry',
  missingRGB:fixed?noStructure.slice():null,background:theme[1],
  gainPercent:fixed?null:100*clip/limit,reversed:!fixed&&$('flip').checked,
  view:tab===1?'Density section':$('mode').selectedOptions[0].textContent}
}
function drawResultKey(ctx,width,method,display){
 const {range,colors,missingRGB}=display
 ctx.fillStyle=theme[1];ctx.fillRect(0,0,width,78)
 ctx.fillStyle=gridInk;ctx.fillRect(0,0,width,1)
 ctx.fillStyle=theme[4];ctx.font='600 13px system-ui'
 const frequency=method.parameters.spectralQC?' · '+(+method.parameters.hz.toPrecision(7))+' Hz':''
 const slope=method.unit==='samples/bin'
 const vertical=slope&&slopeVertical(method,range[1])
 const heading=method.method+frequency+'  ·  '+display.view
 ctx.fillText(heading+(vertical&&width>=580?'  ·  ±'+vertical:''),14,20,width-155)
 ctx.textAlign='right';ctx.font='12px system-ui'
 const fixedLabel=slope?(display.axis==='increasing inline'?'+ toward higher IL':'+ toward higher XL'):'Fixed scale'
 ctx.fillText(display.mode==='fixed'?fixedLabel:'Amplitude scale',width-14,20,132)
 const span=Math.floor(width-145),lookup=ramp(colors)
 for(let i=0;i<span;i++){
  ctx.fillStyle='rgb('+lookup[Math.round(i*1023/(span-1))].join()+')'
  ctx.fillRect(14+i,30,1,15)
 }
 ctx.fillStyle=theme[4];ctx.font='12px monospace'
 for(let i=0;i<=4;i++){
  if(width<500&&i%2)continue
  ctx.textAlign=i===0?'left':i===4?'right':'center'
  const value=range[0]+(range[1]-range[0])*i/4
  ctx.fillText(String(+value.toPrecision(4)),14+span*i/4,63,span/(width<500?2:4))
 }
 ctx.textAlign='left';ctx.font='12px system-ui'
 if(missingRGB){
  ctx.fillStyle='rgb('+missingRGB.join()+')';ctx.fillRect(width-109,30,15,15)
  ctx.fillStyle=theme[4];ctx.fillText('No data',width-86,43)
 }else ctx.fillText('Gaps unfilled',width-110,43)
}
function saveKeyedResult(method,display){
 const ratio=cv.width/W,height=Math.ceil(78*ratio)
 if(W<320||cv.width*(cv.height+height)>32000000)return warn('Resize the viewport for a keyed PNG.')
 const out=document.createElement('canvas')
 out.width=cv.width;out.height=cv.height+height
 const ctx=out.getContext('2d')
 ctx.drawImage(cv,0,0)
 ctx.translate(0,cv.height);ctx.scale(ratio,ratio)
 drawResultKey(ctx,W,method,display)
 out.toBlob(blob=>blob?download(blob,method.unit==='samples/bin'?'Seis3D-'+method.method.split(' ')[0].toLowerCase()+'-slope.png':method.parameters.spectralQC?'Seis3D-spectral-phase.png':['Hz','degrees'].includes(method.unit)?'Seis3D-analytic.png':'Seis3D-structural.png'):warn('PNG export failed.'))
}
async function resultPanel(){
 const result=backup,method=resultMethods.get(result)
 if(!method)return warn('Apply a processing workbench method first.')
 panel('Result QC',`<div id=resultReview>
 <div class=scopeLine><strong>${method.method}</strong>Layer B · Loaded window · ${method.unit} · ${escapeText(method.engine)}</div>
 <div id=engineReview hidden>
 <div class=row><strong id=checkTitle></strong><button hidden id=largestCheck class=push>Inspect largest relative error</button></div>
 <div id=checkStats></div><small id=checkDetail></small>
 </div>
 <div id=scanResult role=status>Scanning samples…</div>
 <div id=resultStats hidden>
 <div class=distribution><div class=row><strong>Sample distribution</strong><small class=push id=binPeak></small></div>
 <div id=frequencyBars role=img aria-label="Linear histogram of finite samples"></div>
 <div class=row><span id=leftBound></span><span class=push id=rightBound></span></div></div>
 <div class=resultColumns><div><h3>Coverage</h3><dl id=resultCounts></dl></div><div><h3>Finite samples</h3><dl id=resultMoments></dl></div></div>
 <canvas hidden id=resultKey width=1280 height=156 style="width:100%;height:78px" aria-label="Layer B color scale"></canvas>
 <small id=resultKeyNote hidden>For a keyed PNG, show layer B in density or slice view without reference mixing.</small>
 <div id=rmsSummary hidden><h3>RMS gates · All loaded traces</h3><p id=rmsTotals></p></div>
 <div id=gainSummary hidden><h3>Gain control</h3><p id=gainCounts></p></div>
 <p id=slopeCoverage hidden></p>
 <div id=slopeSummary hidden><h3>Rejected slope samples</h3><p id=slopeCounts></p></div>
 <div id=spectralSummary hidden><h3>Hann analysis</h3><p id=spectralCounts></p></div>
 <h3>Processing record</h3><p id=resultMethod></p>
 <small>All loaded traces before display gain and filtering by trace selection. Above clip counts values exceeding the processing clip in magnitude, independent of the visible scale. Blank samples include masked edges and undefined values.</small>
 </div></div><div class=actions><button onclick="closeLab()">Close</button><button id=reviewGates hidden onclick="rmsPanel()">RMS gate map</button><button hidden id=saveKeyed>Save keyed PNG</button><button class="primary push" disabled id=saveResult>Save QC JSON</button></div>`)
 const audit=method.parameters.rmsChecks
 if(audit){
  $('resultMethod').nextElementSibling.textContent='All loaded traces before display gain. Counts above clip use the processing clip.'
  const {tiles,finite,blank,worst,fallback}=audit
  $('engineReview').hidden=false
  $('checkTitle').textContent=fallback?'CPU restart · '+fallback:'WebGPU spot checks · Direct CPU gates'
  $('checkStats').textContent=fallback?'Discarded GPU tiles · '+tiles+' · Recomputed all traces on CPU':
   tiles+' tiles · '+finite.toLocaleString('en-US')+' finite · '+blank+' blank · Max relative error '+
   (worst?audit.maxRelative.toExponential(3):'—')+' · Limit '+audit.tolerance.toExponential()
  $('checkDetail').textContent=fallback?'Only the CPU result and its gate statuses are retained.':
   worst?'Largest relative error at source trace '+sourceId(worst.traceIndex)+', sample '+worst.sample+
    ' · CPU '+worst.reference.toPrecision(9)+' · GPU '+worst.value.toPrecision(9):'All sampled gates were blank.'
  if(volume&&worst&&!fallback&&gateFlags.has(result)){
   $('largestCheck').hidden=false
   $('largestCheck').onclick=()=>{if(backup===result)rmsPanel(worst)}
  }
 }
 const status=$('scanResult')
 const current=()=>lab.open&&status.isConnected&&backup===result
 const display=structuralDisplay()
 const slopeLimit=display?.unit==='samples/bin'?display.range[1]:null
 const s=await resultDistribution(result,method.scope.samplesPerTrace,method.threshold,p=>{
  if(!current())return false
  status.textContent='Scanning samples · '+Math.floor(100*p)+'%'
  return true
 },slopeLimit)
 if(!s||!current()){
  status.textContent='Result changed. Reopen Result QC.'
  return
 }
 const count=x=>x.toLocaleString('en-US')
 const value=x=>x===null?'—':String(+x.toPrecision(7))
 const rows=(id,items)=>$(id).innerHTML=items.map(([key,v])=>'<dt>'+key+'</dt><dd>'+v+'</dd>').join('')
 status.hidden=true
 $('resultStats').hidden=false
 rows('resultCounts',[['Valid',count(s.valid)+' · '+(100*s.valid/s.total).toFixed(2)+'%'],['Blank',count(s.missing)],
  ['Empty traces',count(s.emptyTraces)],['Above clip',count(s.above)],['Clip ±',value(method.threshold)]])
 rows('resultMoments',[['Minimum',value(s.min)],['Maximum',value(s.max)],['Mean',value(s.mean)],['RMS',value(s.rms)],['Std. deviation',value(s.stdDev)]])
 const peak=Math.max(...s.bins)
 $('binPeak').textContent=peak?(s.min===s.max?'Constant value':'64 bins')+' · Peak count '+count(peak):'No finite samples'
 $('leftBound').textContent=value(s.min)
 $('rightBound').textContent=s.min===s.max?'':value(s.max)
 if(peak)s.bins.forEach((qty,i)=>{
  if(s.max===s.min&&i)return
  const bar=document.createElement('span')
  bar.style.height=100*qty/peak+'%'
  const edge=j=>value(s.min+(s.max-s.min)*j/64)
  bar.title=edge(i)+' to '+edge(i+1)+' · '+count(qty)+' samples'
  $('frequencyBars').append(bar)
 })
 const {traces,samplesPerTrace,vertical}=method.scope
 $('resultMethod').textContent=processLabel+' · '+count(traces)+' traces × '+count(samplesPerTrace)+' samples · Step '+vertical.step+' '+vertical.unit
 if(method.parameters.gateQC){
  const q=method.parameters.gateQC
  $('reviewGates').hidden=!volume||!gateFlags.has(result)
  $('rmsSummary').hidden=false
  $('rmsTotals').textContent=count(q.missing)+' missing centers · '+count(q.lowCoverage)+' below coverage'+
   (method.parameters.gainQC?'':' · '+count(q.zero)+' zero RMS gates')
 }
 if(method.parameters.gainQC){
  const {limitedSamples,limitedTraces,zeroRmsSamples}=method.parameters.gainQC
  $('gainSummary').hidden=false
  $('gainCounts').textContent=(method.parameters.gainLimit?
   count(limitedSamples)+' samples limited across '+count(limitedTraces)+' traces'+
    (s.valid?' · '+(100*limitedSamples/s.valid).toFixed(2)+'% of valid samples':''):'Unlimited gain')+
   ' · '+count(zeroRmsSamples)+' zero RMS gates'
 }
 if(method.parameters.slopeQC){
  const q=method.parameters.slopeQC
  $('slopeSummary').hidden=false
  $('slopeCounts').textContent=count(q.neighbors)+' missing neighbors · '+count(q.edges)+' trace ends · '+count(q.invalid)+' gaps or no variance\n'+
   count(q.weak)+' below 0.65 · '+count(q.limit)+' search limit · '+count(q.ambiguous)+' competing peaks · '+count(q.flat)+' flat peaks'
 }
 if(method.parameters.spectralQC){
  const {requestedHz,hz,bin,phaseConvention,spectralQC:q}=method.parameters
  $('spectralSummary').hidden=false
  $('spectralCounts').textContent=value(requestedHz)+' Hz requested · '+value(hz)+' Hz applied · Bin '+bin+
   (phaseConvention?' · Cosine phase at gate center':'')+'\nBlank samples · '+count(q.edges)+' at edges · '+
   count(q.gaps)+' with gaps'+(phaseConvention?' · '+count(q.weak)+' weak coefficients':' · '+count(q.overflow)+' outside float range')
 }
 if(method.parameters.fft)$('resultMethod').textContent+=' · Independent finite runs'
 if(method.parameters.batch){
  const {batches,bufferBytes,tileRows,tileCols}=method.parameters.batch
  const label=tileRows?(batches===1?'tile':'tiles')+' · '+tileRows+' IL × '+tileCols+' XL maximum':batches===1?'batch':'batches'
  const unit=audit&&!audit.fallback?(batches===1?' WebGPU tile':' WebGPU tiles'):' CPU '+label
  $('resultMethod').textContent+=' · '+count(batches)+unit+' · '+batchMemory(bufferBytes)+' input buffer'
 }
 if(method.parameters.phaseFloorPercent!=null)$('resultMethod').textContent+=' · Floor '+method.parameters.phaseFloorPercent+'% of run peak'
 const {adjacentInlines,usedInlines}=method.parameters
 if(adjacentInlines)$('resultMethod').textContent+=' · Adjacent IL '+(usedInlines.length?usedInlines.join(', '):'excluded ('+adjacentInlines.join(', ')+')')
 if(s.outsideSlopeScale){
  const {below,over,limit}=s.outsideSlopeScale
  $('slopeCoverage').hidden=false
  $('slopeCoverage').textContent='Outside display range · '+count(below)+' below −'+limit+' · '+count(over)+' above +'+limit+' samples/bin'
 }
 if(display){
  const key=$('resultKey'),ctx=key.getContext('2d')
  key.hidden=$('saveKeyed').hidden=false
  key.setAttribute('aria-label',method.method+' · '+display.mode+' scale '+display.range.join(' to '))
  ctx.scale(2,2);drawResultKey(ctx,640,method,display)
  $('saveKeyed').onclick=()=>{
   if(!current()||JSON.stringify(structuralDisplay())!==JSON.stringify(display))return warn('Display changed. Reopen Result QC.')
   saveKeyedResult(method,display)
  }
 }else if(semblanceResults.has(result)||['degrees','Hz','samples/bin'].includes(method.unit))$('resultKeyNote').hidden=false
 $('saveResult').disabled=false
 $('saveResult').onclick=()=>{
  if(!current())return warn('Result changed. Reopen Result QC.')
  const report={schema:'seis3d.result.v1',version:'4.64.0',layer:'B',...method,...(display?{display}:{}),statistics:s}
  download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'Seis3D-result-QC.json')
 }
}
const semblanceResults=new WeakMap(),slopeMargins=new WeakMap()
// Fixed spatial aperture per central trace. Skip empty bins, never cross a row boundary.
// Read only the rows needed by the 3 × 3 stencil. Keep source order in
// memory and use the sorted grid to translate displayed crosslines.
function inlineMargins(d){
 if(!d.inlineCount||!inlinePlan()||d.count!==G.length||d.shape[1]!==X.length)return null
 const {source,start,stride,offset,count,total,fmt,little}=d
 const rows=[]
 if(offset>0)rows.push(offset-X.length)
 if(offset+count<total)rows.push(offset+count)
 const bytes=rows.length*X.length*d.n*4
 return {source,start,stride,offset,total,fmt,little,rows,bytes,descending:d.options.axes.inline[1]<0}
}
function marginLabel(row){
 const [origin,step]=D.options.axes.inline
 return origin+step*(row/X.length)
}
function adjoiningRow(plan,low){
 return plan.rows.find(row=>((row<plan.offset)!==plan.descending)===low)
}
async function readMargins(plan,width,n,traceCount){
 const {source,start,stride,offset,total,fmt,little,rows,bytes,descending}=plan
 const method={f4:'getFloat32',f8:'getFloat64',i4:'getInt32',i2:'getInt16',i1:'getInt8',
  u4:'getUint32',u2:'getUint16',u1:'getUint8'}[fmt]
 const size=Number(fmt[1])
 if(!method||stride!==n*size||source.size!==start+total*stride||
    bytes!==rows.length*width*n*4||bytes>16777216)throw Error('Invalid inline margin layout or size')
 const samples=new Float32Array(bytes/4),margin={samples}
 let dest=0
 for(const row of rows){
  if(row<0||row+width>total)throw Error('Invalid adjoining inline')
  margin[(row<offset)!==descending?'low':'high']=traceCount+dest/n
  const first=start+row*stride,last=first+width*stride
  for(let p=first;p<last;p+=1048576){
   const end=Math.min(p+1048576,last)
   const view=new DataView(await source.slice(p,end).arrayBuffer())
   if(view.byteLength!==end-p)throw Error('Incomplete adjoining inline')
   for(let k=0;k<view.byteLength;k+=size){
    const value=Math.fround(view[method](k,little))
    samples[dest++]=Number.isFinite(value)?value:NaN
   }
  }
 }
 return margin
}
function semblanceBins(grid,width,cell,n,margin,line){
 const offsets=[]
 for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
  if(line&&y!==0)continue
  const col=cell%width+x,index=cell+y*width+x
  if(col<0||col>=width)continue
  let k=grid[index]
  if(margin&&(index<0||index>=grid.length)){
   const row=index<0?margin.low:margin.high
   if(row!==undefined)k=row+grid[col]%width
  }
  if(k>=0)offsets.push(k*n)
 }
 return offsets
}
function windowAttribute(values,n,{attr,radius,grid,width,minValid=0,minBins=2,margin,line,discontinuity,agcMode,gainLimit,gainQC,flags,gateQC},batch=null){
 const out=batch?batch.result:new Float32Array(values.length).fill(NaN)
 const span=2*radius+1
 const {top,bottom,count}=batch?.workspace||{
  top:new Float64Array(span),bottom:new Float64Array(span),count:new Uint32Array(span)}
 const cells=batch?batch.length:grid?grid.length:values.length/n
 for(let cell=0;cell<cells;cell++){
  const tile=batch?.tile
  const j=tile?(1+Math.floor(cell/tile.cols))*tile.pitch+1+cell%tile.cols:
   batch?.indices?cell+1:grid?grid[cell]:cell
  if(j<0)continue
  let neighbors=null,destination=j
  if(tile){
   // Only the interior writes output. The surrounding ring contributes
   // samples from other tiles or optional source inlines outside the group.
   const ids=batch.indices
   destination=ids[j]
   if(destination<0)continue
   neighbors=[]
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const slot=j+dy*tile.pitch+dx,id=ids[slot]
    if(id<0)continue
    neighbors.push(id>=batch.traceCount?values.length+(id-batch.traceCount)*n:slot*n)
   }
   if(neighbors.length<minBins)continue
  }else if(batch?.indices){
   // Input is in sorted grid order, output in original file order.
   // Reject row ends even if the next row is present in the same batch.
   const col=(batch.first+cell)%width,ids=batch.indices
   destination=ids[j]
   if(col===0||col===width-1||destination<0||ids[j-1]<0||ids[j+1]<0)continue
   neighbors=[(j-1)*n,j*n,(j+1)*n]
  }else if(batch){
   destination=batch.first+cell
  }else if(grid){
   neighbors=semblanceBins(grid,width,cell,n,margin,line)
   if(neighbors.length<minBins)continue
  }
  let floor=0,limited=false
  if(agcMode&&(gainLimit||gainQC?.curve)){
   let energy=0,valid=0
   for(let k=j*n;k<(j+1)*n;k++){
    const x=values[k]
    if(Number.isFinite(x)){energy+=x*x;valid++}
   }
   const reference=valid?Math.sqrt(energy/valid):0
   if(gainLimit)floor=reference/gainLimit
   if(gainQC?.curve)gainQC.reference=reference
  }
  // Each gate straddles one block boundary. Combine suffixes on the left
  // with a growing prefix on the right, avoiding subtraction of a large
  // earlier spike from a cumulative sum. For variance merge Welford moments.
  let a,b,m
  function add(z){
   if(z<0||z>=n)return
   const v=values[j*n+z]
   if(!Number.isFinite(v))return
   if(neighbors){
    let sum=0,sq=0
    for(const base of neighbors){
     const x=base<values.length?values[base+z]:margin.samples[base-values.length+z]
     if(!Number.isFinite(x))return
     sum+=x;sq+=x*x
    }
    a+=sum*sum;b+=neighbors.length*sq
   }else if(attr===10){
    const delta=v-a
    a+=delta/(m+1);b+=delta*(v-a)
   }else if(attr===8)a+=Math.abs(v)
   else b+=v*v
   m++
  }
  for(let start=-radius;start<n-radius;start+=span){
   const end=start+span
   a=b=m=0
   for(let l=Math.min(end,n)-1;l>=start;l--){
    add(l)
    top[l-start]=a;bottom[l-start]=b;count[l-start]=m
   }
   a=b=m=0
   for(let k=0;k<span;k++){
    const z=start+k+radius
    if(z>=n)break
    if(k)add(end+k-1)
    const total=count[k]+m
    if(!total||!Number.isFinite(values[j*n+z])){
     if(gateQC)gateQC.missing++
     continue
    }
    const length=1+Math.min(radius,z)+Math.min(radius,n-1-z)
    if(total*100<length*minValid){
     if(flags){
      const i=destination*n+z
      flags[i>>>2]|=3<<((i&3)*2)
      gateQC.lowCoverage++
     }
     continue
    }
    const sum=top[k]+a,energy=bottom[k]+b
    let v
    switch(attr){
     case 7:{
      const local=Math.sqrt(energy/total),rms=Math.max(floor,local)
      // Count finite, accepted gates only. A zero-energy gate has no
      // defined amplification and always yields zero for a finite center.
      if(flags&&(!local||local<floor)){
       const i=destination*n+z
       flags[i>>>2]|=(local?1:2)<<((i&3)*2)
       if(local)gateQC.limited++
       else gateQC.zero++
      }
      if(gainQC){
       if(!local)gainQC.zeroRmsSamples++
       else if(local<floor){
        gainQC.limitedSamples++
        if(!limited){gainQC.limitedTraces++;limited=true}
       }
       if(gainQC.curve&&local)gainQC.curve[z]=gainQC.reference/rms
      }
      v=agcMode?(rms?values[j*n+z]/rms:0):rms;break
     }
     case 8:v=sum/total;break
     case 9:v=energy;break
     case 10:{
      const correction=(top[k]-a)**2*count[k]*m/total
      v=Math.sqrt(Math.max(0,(energy+correction)/total))
      break
     }
     case 11:v=energy?Math.max(0,Math.min(1,sum/energy)):NaN;if(discontinuity)v=1-v;break
    }
    if(Number.isFinite(Math.fround(v)))out[destination*n+z]=v
   }
  }
 }
 return out
}
// A symmetric Hann spans 2r sampling intervals. Each tile reads its
// own halo from the original trace, so edges never wrap into another trace.
function hannWeights({radius:r,bin,attr}){
 const phase=attr===13,weights=phase?new Float64Array(2*r+1):null
 const re=new Float64Array(2*r+1),im=new Float64Array(2*r+1)
 for(let j=0;j<=2*r;j++){
  const angle=Math.PI*j/r,w=(1-Math.cos(angle))/r
  // Negative Fourier sign and a center origin give cosine phase at k.
  const theta=phase?Math.PI*bin*(r-j)/r:bin*angle
  if(phase)weights[j]=w
  re[j]=w*Math.cos(theta);im[j]=w*Math.sin(theta)
 }
 return {re,im,weights}
}
// Reuse the same coefficients and write completed traces into their final
// positions. The caller initializes the output to NaN, including trace ends.
function spectralVolume(values,n,opt,out=new Float32Array(values.length).fill(NaN),coeff=hannWeights(opt)){
 const {radius:r,spectralQC:q}=opt,{re,im,weights}=coeff,phase=opt.attr===13
 if(q)q.edges+=2*r*(values.length/n)
 for(let base=0;base<values.length;base+=n){
  for(let tile=r;tile<n-r;tile+=256){
   const end=Math.min(tile+256,n-r)
   for(let k=tile;k<end;k++){
    let a=0,b=0,scale=0
    for(let j=0;j<=2*r;j++){
     const v=values[base+k-r+j]
     a+=re[j]*v;b+=im[j]*v
     if(phase)scale+=weights[j]*Math.abs(v)
    }
    const magnitude=Math.sqrt(a*a+b*b)
    if(!Number.isFinite(magnitude)){
     // Missing samples invalidate the entire gate, including zero-weight ends.
     if(q)q.gaps++
    }else if(phase){
     if(magnitude>0.001*scale)out[base+k]=Math.atan2(b,a)*180/Math.PI
     else if(q)q.weak++
    }else if(Number.isFinite(Math.fround(magnitude)))out[base+k]=magnitude
    else if(q)q.overflow++
   }
  }
 }
 return out
}
function spectralCostExceeded(d,r){
 return d.count*(d.n-2*r)*(2*r+1)>1500000000
}
function spectralDefaults(d){
 const original=Math.min(25,Math.floor((d.n-1)/2))
 let radius=original
 while(radius>2&&spectralCostExceeded(d,radius))radius--
 const bin=Math.max(1,Math.min(radius-1,radius===original?6:Math.round(6*radius/25)))
 return {radius,bin}
}
function spectralSettings(event){
 const radius=num('spectralRadius'),dt=traceStep(0)
 const target=$('spectralTarget'),index=$('spectralBin'),info=$('spectralInfo')
 const graph=$('localSpectrum'),readout=$('spectralReadout')
 if(event){
  warn('')
  if(event.target===target||event.target===index)target.dataset.mode=event.target===target?'hz':'bin'
 }
 const fail=message=>{
  $('spectralGate').hidden=graph.hidden=true;readout.textContent='';info.textContent=message
  return null
 }
 if(D.depthStep||!D.dt||!(dt>0)||timingIssue||D.variable)return fail('Requires time data with a known uniform interval and trace length.')
 const max=Math.min(512,Math.floor((D.n-1)/2))
 if(max<2)return fail('Requires at least five samples.')
 if(!Number.isInteger(radius)||radius<2||radius>max)return fail('Choose a radius of 2 to '+max+' samples.')
 const step=500/(radius*dt)
 const byHz=target.dataset.mode==='hz'
 if(byHz){
  const ratio=target.valueAsNumber/step
  const nearest=Math.round(ratio+Number.EPSILON*Math.max(1,ratio))
  if(!(nearest>0&&nearest<radius)){
   index.value=''
   return fail('Choose a target near a usable bin from '+(+step.toPrecision(7))+' to '+(+(step*(radius-1)).toPrecision(7))+' Hz. DC and Nyquist are excluded.')
  }
  index.value=nearest
 }
 const bin=index.valueAsNumber
 if(!Number.isInteger(bin)||bin<1||bin>=radius){
  target.value=''
  return fail('Choose a frequency bin from 1 to '+(radius-1)+'.')
 }
 const hz=bin*step,requestedHz=byHz?target.valueAsNumber:hz
 if(!byHz)target.value=+hz.toPrecision(12)
 const diff=hz-requestedHz
 $('requestKey').classList.toggle('lightTarget',!!theme[7])
 info.textContent=hz.toFixed(3)+' Hz applied'+(Math.abs(diff)>1e-9?' ('+(diff>0?'+':'')+diff.toFixed(3)+' Hz)':'')+
  ' · '+step.toFixed(3)+' Hz per bin · '+(2*radius+1)+' samples · '+(+(2*radius*dt).toPrecision(9))+' ms span'
 if(spectralCostExceeded(D,radius))info.textContent+=' · Over processing limit. Reduce the radius or load a smaller region.'
 const settings={attr:num('attr'),radius,bin,hz,requestedHz,binSpacingHz:step}
 drawLocalSpectrum(graph,readout,settings)
 return settings
}
// The editor cursor is independent of the survey cursor. Draw even an
// incomplete gate so a user can move off a trace edge or missing sample.
function drawSpectralGate(j,r,z){
 const plot=$('spectralGate'),n=D.n
 const span=Math.min(n,Math.max(65,4*r+1))
 const lo=Math.max(0,Math.min(n-span,z-Math.floor(span/2))),hi=lo+span-1
 const raw=D.values.subarray(j*n,(j+1)*n),dt=traceStep(0)
 const time=k=>+(originTime+k*dt).toPrecision(8)
 plot.hidden=false
 const w=plot.clientWidth,h=plot.clientHeight,dpr=devicePixelRatio||1
 if(w<120)return
 plot.width=Math.round(w*dpr);plot.height=Math.round(h*dpr)
 const g=plot.getContext('2d')
 g.scale(dpr,dpr)
 const left=48,right=w-48,dx=(right-left)/(span-1),x=k=>left+dx*(k-lo)
 const middle=(h-20)/2,amplitude=middle-6
 let peak=0
 for(let k=lo;k<=hi;k++)if(Number.isFinite(raw[k]))peak=Math.max(peak,Math.abs(raw[k]))
 g.fillStyle=theme[1];g.fillRect(0,0,w,h)
 g.fillStyle=getComputedStyle(plot).getPropertyValue('--tint')
 const start=Math.max(0,z-r),end=Math.min(n-1,z+r)
 g.fillRect(x(start),0,x(end)-x(start),h-20)
 g.font='12px sans-serif';g.fillStyle=theme[5];g.fillText('ms',8,h-5)
 const ticks=Math.min(span-1,Math.max(1,Math.floor((right-left)/92)))
 for(let i=0;i<=ticks;i++){
  const k=lo+Math.round((span-1)*i/ticks)
  g.fillStyle=theme[3];g.fillRect(x(k),0,1,h-20)
  g.fillStyle=theme[5];g.textAlign='center';g.fillText(time(k),x(k),h-5,80)
 }
 g.fillStyle=theme[3];g.fillRect(left,middle,right-left,1)
 g.strokeStyle=theme[6];g.lineWidth=1.5;g.beginPath()
 for(let k=start;k<=end;k++){
  const taper=.5+.5*Math.cos(Math.PI*(k-z)/r)
  g.lineTo(x(k),middle+amplitude*(1-2*taper))
 }
 g.stroke()
 g.strokeStyle=theme[4];g.lineWidth=1.2;g.beginPath()
 let next=false
 for(let k=lo;k<=hi;k++){
  if(!Number.isFinite(raw[k])){next=false;continue}
  const y=middle-amplitude*raw[k]/(peak||1)
  g[next?'lineTo':'moveTo'](x(k),y)
  if(!next&&(k===hi||!Number.isFinite(raw[k+1])))g.lineTo(x(k)+1,y)
  next=true
 }
 g.stroke()
 g.fillStyle=theme[6];g.fillRect(x(z),0,1,h-20)
 g.fillText('1',right+19,12);g.fillText('0',right+19,h-24)
 function move(k){
  $('spectralSample').value=Math.max(0,Math.min(n-1,k))
  spectralSettings()
 }
 plot.onclick=e=>move(Math.max(lo,Math.min(hi,lo+Math.round((e.offsetX-left)/dx))))
 plot.onkeydown=e=>{
  const k={ArrowLeft:z-1,ArrowRight:z+1,Home:0,End:n-1}[e.key]
  if(Number.isInteger(k)){e.preventDefault();e.stopPropagation();move(k)}
 }
}
function drawLocalSpectrum(chart,readout,{radius:r,bin,binSpacingHz:step,requestedHz}){
 const j=volume&&tab===0?at(B,A):trace,z=$('spectralSample').valueAsNumber,n=2*r+1
 if(!(j>=0&&j<D.count)||!Number.isInteger(z)||z<0||z>=D.n){
  chart.hidden=$('spectralGate').hidden=true
  readout.textContent=!(j>=0&&j<D.count)?'Select a loaded trace.':'Enter a sample from 0 to '+(D.n-1)+'.'
  return
 }
 drawSpectralGate(j,r,z)
 const location='Trace '+sourceId(j)+' · Sample '+z+' ('+(+(originTime+z*traceStep(0)).toPrecision(9))+' ms)'
 if(z<r||z+r>=D.n){
  chart.hidden=true
  readout.textContent=location+' · Blank at trace edge. A complete gate is required.'
  return
 }
 const frame=D.values.subarray(j*D.n+z-r,j*D.n+z+r+1)
 if(!frame.every(Number.isFinite)){
  chart.hidden=true
  readout.textContent=location+' · Blank gate with missing samples.'
  return
 }
 // Cache only this cursor window's interior Hann bins. Never scan the volume to preview.
 let local=chart.local
 if(!local||local.r!==r||local.j!==j||local.z!==z||local.source!==D.values){
  const amplitudes=new Float64Array(r)
  let peak=0
  for(let k=1;k<r;k++){
   let a=0,b=0
   const delta=Math.PI*k/r,cos=Math.cos(delta),sin=Math.sin(delta)
   let x=1,y=0
   for(let i=1;i<2*r;i++){
    const next=x*cos-y*sin
    y=x*sin+y*cos;x=next
    const v=frame[i]*(1-Math.cos(Math.PI*i/r))/r
    a+=v*x;b+=v*y
   }
   amplitudes[k]=Math.hypot(a,b)
   peak=Math.max(peak,amplitudes[k])
  }
  local=chart.local={amplitudes,peak,r,j,z,source:D.values}
 }
 const {amplitudes,peak}=local
 const phase=spectralVolume(frame,n,{attr:13,radius:r,bin})[r]
 const value=spectralVolume(frame,n,{attr:12,radius:r,bin})[r]
 readout.textContent=location+' · Gate '+(z-r)+'–'+(z+r)+' · Amplitude '+(Number.isFinite(value)?+value.toPrecision(6):'overflow')+
  ' · Phase '+(Number.isFinite(phase)?phase.toFixed(2)+'°':'blank (weak)')
 chart.hidden=false
 const width=chart.clientWidth,height=chart.clientHeight,dpr=devicePixelRatio||1
 if(width<120)return
 chart.width=Math.round(width*dpr);chart.height=Math.round(height*dpr)
 const g=chart.getContext('2d')
 g.scale(dpr,dpr)
 const left=54,right=width-42,bottom=height-22,dy=bottom-12,dx=(right-left)/r
 g.fillStyle=theme[1];g.fillRect(0,0,width,height)
 g.font='12px sans-serif';g.textAlign='right'
 for(let i=0;i<=2;i++){
  const y=12+dy*i/2
  g.fillStyle=theme[5];g.fillText((100-50*i)+'%',left-6,y+4)
  g.fillStyle=theme[3];g.fillRect(left,y,right-left,1)
 }
 const ticks=Math.max(1,Math.min(6,Math.floor((right-left)/86)))
 g.fillStyle=theme[5];g.fillText('Hz',left-12,height-6)
 g.textAlign='center'
 for(let i=0;i<=ticks;i++)g.fillText(+(step*r*i/ticks).toPrecision(5),left+(right-left)*i/ticks,height-6,76)
 const w=Math.min(32,Math.max(1,dx*.65))
 for(let k=1;k<r;k++){
  const h=dy*amplitudes[k]/(peak||1),x=left+dx*k
  g.fillStyle=k===bin?theme[6]:theme[5]
  if(k===bin){
   g.save();g.globalAlpha=.18;g.fillRect(x-w/2,6,w,bottom-6);g.restore()
   g.fillRect(x-.75,6,1.5,bottom-6)
  }
  g.fillRect(x-w/2,bottom-h,w,h)
 }
 const targetX=left+dx*requestedHz/step
 if(Math.abs(targetX-(left+dx*bin))>.5){
  g.strokeStyle=theme[7]?'#944500':'#ffbb65';g.lineWidth=2;g.setLineDash([4,3])
  g.beginPath();g.moveTo(targetX,4);g.lineTo(targetX,bottom);g.stroke()
 }
 function select(k){
  $('spectralBin').value=Math.min(r-1,Math.max(1,k))
  spectralSettings({target:$('spectralBin')})
 }
 chart.onclick=e=>select(Math.round((e.offsetX-left)/dx))
 chart.onkeydown=e=>{
  const k={ArrowLeft:bin-1,ArrowRight:bin+1,Home:1,End:r-1}[e.key]
  if(Number.isInteger(k)){e.preventDefault();e.stopPropagation();select(k)}
 }
}
// Search a symmetric three-trace aperture. Each tile reads its own time halo.
// Return the fitted slope or a single, mutually exclusive rejection reason.
function slopePeak(scores,base,lag){
 let peak=-Infinity,best=0
 for(let j=0;j<=2*lag;j++){
  const v=scores[base+j]
  if(!Number.isFinite(v))return 'invalid'
  if(v>peak){best=j;peak=v}
 }
 if(peak<.65)return 'weak'
 if(best===0||best===2*lag)return 'limit'
 for(let j=0;j<=2*lag;j++){
  if(Math.abs(j-best)>1&&scores[base+j]>=peak-.01)return 'ambiguous'
 }
 const l=scores[base+best-1],u=scores[base+best+1],curve=2*peak-l-u
 return curve>1e-6?best-lag+.5*(u-l)/curve:'flat'
}
// Preview starts at the same 256-sample boundary as processing, so running
// sums use the same rounding history. No trace-length scratch arrays.
function slopeTrace(left,values,right,n,{radius:r,lag,slopeQC:q},scores,out,probe){
 const tile=256,size=2*r+1,edge=r+lag
 if(q)q.edges+=2*edge
 const first=probe?edge+Math.floor((probe.z-edge)/tile)*tile:edge
 for(let start=first;start<n-edge;start+=tile){
  const end=Math.min(n-edge,start+tile)
  for(let h=-lag;h<=lag;h++){
   let x=0,y=0,z=0,xx=0,yy=0,zz=0,xy=0,yz=0,bad=0
   // Removing an invalid triplet restores the sums for later valid windows.
   function update(i,sign){
    const u=left[i-h],v=values[i],w=right[i+h]
    if(!Number.isFinite(u+v+w)){bad+=sign;return}
    x+=sign*u;y+=sign*v;z+=sign*w
    xx+=sign*u*u;yy+=sign*v*v;zz+=sign*w*w
    xy+=sign*u*v;yz+=sign*v*w
   }
   for(let i=start-r;i<start+r;i++)update(i,1)
   for(let i=start;i<end;i++){
    update(i+r,1)
    const vx=size*xx-x*x,vy=size*yy-y*y,vz=size*zz-z*z
    const valid=!bad&&vx>1e-12*xx&&vy>1e-12*yy&&vz>1e-12*zz
    scores[(i-start)*(2*lag+1)+lag+h]=valid?
     Math.min((size*xy-x*y)/Math.sqrt(vx*vy),(size*yz-y*z)/Math.sqrt(vy*vz)):NaN
    update(i-r,-1)
   }
  }
  for(let i=start;i<end;i++){
   const base=(i-start)*(2*lag+1)
   if(probe&&i!==probe.z)continue
   const value=slopePeak(scores,base,lag)
   if(probe){
    probe.scores=scores.slice(base,base+2*lag+1)
    probe.value=typeof value==='number'?Math.fround(value):value
    return
   }
   if(typeof value==='number')out[i]=value
   else if(q)q[value]++
  }
 }
}
// Tiled input uses one bin of overlap. Only centers write to source order.
// The untiled path supports direct whole-grid reference calculations.
function slopeVolume(values,n,opt,batch){
 const {grid,width,attr,lag,margin,slopeQC:q}=opt
 const tile=batch?.tile,ids=batch?.indices||grid,out=batch?.result||new Float32Array(values.length).fill(NaN)
 const pitch=tile?.pitch||width,rows=tile?.rows||grid.length/width,cols=tile?.cols||width
 const scores=batch?.scores||new Float64Array((2*lag+1)*256),count=out.length/n
 function traceAt(k){
  const id=ids[k]
  if(!(id>=0))return null
  if(id>=count)return margin.samples.subarray((id-count)*n,(id-count+1)*n)
  const pos=tile?k:id
  return values.subarray(pos*n,(pos+1)*n)
 }
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const k=tile?(y+1)*pitch+x+1:y*pitch+x,id=ids[k]
  if(!(id>=0))continue
  function neighbor(dir){
   if(attr===15)return !tile&&(x+dir<0||x+dir>=cols)?null:traceAt(k+dir)
   if(tile||y+dir>=0&&y+dir<rows)return traceAt(k+dir*pitch)
   const row=dir<0?margin?.low:margin?.high
   if(row==null)return null
   const j=row-count+id%width
   return margin.samples.subarray(j*n,(j+1)*n)
  }
  const left=neighbor(-1),right=neighbor(1)
  if(!left||!right){
   if(q)q.neighbors+=n
   continue
  }
  slopeTrace(left,traceAt(k),right,n,opt,scores,out.subarray(id*n,(id+1)*n))
 }
 return out
}
function maxSlopeLag(){
 return Math.floor((300000000/D.values.length-1)/2)
}
function slopeSettings(attr){
 const radius=num('slopeRadius'),lag=num('slopeLag'),axis=attr===14?Y:X
 const margins=attr===14&&$('useMargins')?.checked?inlineMargins(D):null
 if(!volume||axis.length+(margins?.rows.length||0)<3||!axis.every((v,i)=>i<2||v-axis[i-1]===axis[1]-axis[0]))
  return 'Select a regular poststack grid with at least three bins along the chosen axis.'
 if(!Number.isInteger(radius)||radius<3||radius>64||!Number.isInteger(lag)||lag<2||lag>12)
  return 'Use a whole radius of 3–64 and a search limit of 2–12 samples.'
 if(2*(radius+lag)>=D.n)return 'The trace is too short for this window and search limit.'
 return {attr,radius,lag,grid:G,width:X.length,margins}
}
function previewSlope(){
 const plot=$('slopePlot'),caption=$('slopeCaption'),attr=num('attr')
 if($('slopeTools').hidden)return
 const opt=slopeSettings(attr),inline=attr===14,axis=inline?'IL':'XL'
 const z=$('slopeSample').valueAsNumber,n=D.n
 const fail=message=>{plot.hidden=true;caption.textContent=message}
 $('slopeBudget').hidden=num('slopeLag')<=maxSlopeLag()
 if(typeof opt==='string')return fail(opt)
 const {radius:r,lag,margins}=opt
 if(!Number.isInteger(z)||z<0||z>=n)return fail('Select a sample from 0 to '+(n-1)+'.')
 if(z<r+lag||z>=n-r-lag)return fail('Blank at trace end. Inspect samples '+(r+lag)+'–'+(n-r-lag-1)+'.')
 const traces=[],labels=[]
 for(let d=-1;d<=1;d++){
  const x=inline?B:B+d,y=inline?A+d:A
  if(margins&&(y<0||y>=Y.length)&&adjoiningRow(margins,y<0)!=null)
   return fail('This gate uses an adjacent source inline. Its samples are read on Apply.')
  const id=x<0||x>=X.length||y<0||y>=Y.length?-1:at(x,y)
  if(!(id>=0))return fail('Blank at a missing bin or grid edge. Select three consecutive loaded bins.')
  traces.push(D.values.subarray(id*n,(id+1)*n))
  labels.push(axis+' '+(inline?Y[y]:X[x]))
 }
 const probe={z}
 slopeTrace(...traces,n,opt,new Float64Array(256*(2*lag+1)),null,probe)
 const {scores,value}=probe
 const reason={invalid:'gap or no variance',limit:'peak at search limit',weak:'below 0.65',ambiguous:'competing peaks',flat:'flat peak'}
 const fit=typeof value==='number'?value.toFixed(4)+' samples/bin':'blank · '+reason[value]
 let best=0,peak=-Infinity
 scores.forEach((v,k)=>{if(v>peak){peak=v;best=k-lag}})
 plot.hidden=false
 function draw(h){
  const width=plot.clientWidth,height=plot.clientHeight,ratio=devicePixelRatio||1
  if(width<160)return
  const selected=scores[h+lag]
  caption.textContent='IL '+Y[A]+' · XL '+X[B]+' · '+slicePosition(z)+' · Slope '+fit+'\nTrial '+h+' samples/bin · Minimum correlation '+(Number.isFinite(selected)?selected.toFixed(4):'undefined')
  plot.width=Math.round(width*ratio);plot.height=Math.round(height*ratio)
  const g=plot.getContext('2d')
  g.scale(ratio,ratio)
  g.fillStyle=theme[1];g.fillRect(0,0,width,height)
  const accent=theme[7]?'#944500':'#ffbb65',left=86,right=width-34,mid=(left+right)/2
  g.font='12px sans-serif'
  function label(msg,x,y,color=theme[5],align='center',max=width){
   g.fillStyle=color;g.textAlign=align;g.fillText(msg,x,y,max)
  }
  function line(x,y,u,v,color){
   g.strokeStyle=color;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
  }
  // Each row shows the original samples aligned at the trial lag.
  const dx=(right-left)/(2*r),sx=i=>mid+i*dx
  let scale=0
  for(const t of traces)for(let k=z-r-lag;k<=z+r+lag;k++)
   if(Number.isFinite(t[k]))scale=Math.max(scale,Math.abs(t[k]))
  for(const i of [-r,0,r]){
   line(sx(i),5,sx(i),110,theme[3])
   label(i>0?'+'+i:i,sx(i),123)
  }
  label('Samples',8,123,theme[5],'left')
  traces.forEach((t,row)=>{
   const center=z+(row-1)*h,y=22+36*row,color=row===1?theme[6]:theme[4]
   label(labels[row],8,y+4,color,'left',left-14)
   line(left,y,right,y,theme[3])
   g.strokeStyle=color;g.lineWidth=1.5;g.beginPath()
   let pen=false
   for(let i=-r;i<=r;i++){
    const v=t[center+i]
    if(!Number.isFinite(v)){pen=false;continue}
    g[pen?'lineTo':'moveTo'](sx(i),y-15*v/(scale||1));pen=true
   }
   g.stroke();g.lineWidth=1
  })
  const top=148,base=height-24,step=(right-left)/(2*lag),x=k=>mid+k*step,y=v=>top+(1-v)*(base-top)/2
  label('Min. corr.',8,top+3,theme[5],'left')
  for(const v of [1,0,-1]){
   line(left,y(v),right,y(v),theme[3]);label(v,left-9,y(v)+4,theme[5],'right')
  }
  g.setLineDash([4,3]);line(left,y(.65),right,y(.65),accent);g.setLineDash([])
  label('0.65',right+3,y(.65)+4,accent,'left')
  line(x(h),top-6,x(h),base,theme[6])
  label('Lag (smp)',8,height-6,theme[5],'left')
  scores.forEach((v,k)=>{
   const i=k-lag,selected=i===h
   if(step>=25||i%2===0||Math.abs(i)===lag)label(i,x(i),height-6,selected?theme[6]:theme[5])
   if(!Number.isFinite(v))return
   if(Number.isFinite(scores[k-1]))line(x(i-1),y(scores[k-1]),x(i),y(v),theme[5])
   g.fillStyle=selected?theme[6]:theme[4];g.beginPath();g.arc(x(i),y(v),selected?5:3,0,2*Math.PI);g.fill()
  })
  plot.onclick=e=>draw(Math.max(-lag,Math.min(lag,Math.round((e.offsetX-mid)/step))))
  plot.onkeydown=e=>{
   const next={ArrowLeft:h-1,ArrowRight:h+1,Home:-lag,End:lag,Enter:best}[e.key]
   if(Number.isInteger(next)){e.stopPropagation();e.preventDefault();draw(Math.max(-lag,Math.min(lag,next)))}
  }
 }
 draw(best)
}
const binError='Minimum bins must be a whole number from 2 to 9.'
const lineOrderError='Use a verified ordered poststack line or a regular grid.'
function showRmsPlan(){
 $('gpuPlan').hidden=num('attr')!==7||!num('computeMode')
 if(!$('gpuPlan').hidden){
  const plan=traceBatchPlan(D,false,null,true)
  $('gpuPlan').textContent=D.n>262144||num('windowRadius')>64?'Outside WebGPU limits · CPU retry':
   plan.batches.toLocaleString('en-US')+(plan.batches===1?' tile · ':' tiles · ')+plan.traces+' traces max · '+batchMemory(plan.bufferBytes)+' input · '+
   batchMemory(plan.resultBytes)+' result'+(volume?' · '+batchMemory(Math.ceil(D.values.length/4))+' QC':'')
 }
}
function attributeControls(){
 const selected=num('attr'),kind=kernelFor(selected),windowed=kind>=7
 for(const b of $('methodList').querySelectorAll('button'))b.setAttribute('aria-pressed',+b.dataset.method===selected)
 const amplitude=kind>=7&&kind<=10
 $('agcTools').hidden=!amplitude
 $('limitField').hidden=selected!==16
 $('confirmLine').hidden=!lineAttribute(selected)||volume
 showAperture(selected)
 previewGain()
 $('windowTools').hidden=!windowed||kind>=12
 if([binError,coverageError,lineOrderError].includes($('warning').textContent))warn('')
 if($('marginField'))$('marginField').hidden=lineAttribute(selected)||kind!==11&&kind!==14
 $('completeField').hidden=$('binField').hidden=kind!==11
 $('coverageField').hidden=kind!==7
 if(lineAttribute(selected))$('binField').hidden=true
 $('rmsChoice').hidden=$('rmsEngine').hidden=selected!==7
 $('coverageNote').hidden=kind!==7&&kind!==11
 if(!$('coverageNote').hidden)describeCoverage()
 $('spectralTools').hidden=kind<12||kind>=14
 $('slopeTools').hidden=kind<14
 if(kind>=14)$('slopeAxis').textContent='Positive slope means later samples toward increasing '+(kind===14?'inline':'crossline')+' numbers.'
 $('clipTools').hidden=kind===13||kind===5
 $('analyticTools').hidden=kind<3||kind>6
 previewLine();previewVolume();previewSlope()
 const lineJob=lineAttribute(selected),volumeJob=volume&&(kind===11&&!lineJob||kind>=14)
 const cpuWindow=amplitude&&(selected!==7||num('computeMode')===0)
 showRmsPlan()
 $('batchPlan').hidden=$('analyticTools').hidden&&!lineJob&&!volumeJob&&!cpuWindow&&$('spectralTools').hidden
 if(!$('batchPlan').hidden){
  const plan=volumeJob?volumeBatchPlan(D,G,X.length):traceBatchPlan(D,lineJob,lineJob&&volume?G:null)
  const {traces,batches,bufferBytes,resultBytes,unit}=plan
  $('batchPlan').textContent='CPU · '+batches.toLocaleString('en-US')+(volumeJob?(batches===1?' tile':' tiles'):(batches===1?' batch':' batches'))+' · '+batchMemory(bufferBytes)+' buffer · '+batchMemory(resultBytes)+' result'+
   (volume&&cpuWindow&&kind===7?' · '+batchMemory(Math.ceil(D.values.length/4))+' QC':'')
  $('batchPlan').title='Up to '+traces.toLocaleString('en-US')+' '+(unit||'traces')+' per batch.'+
   (volumeJob?' Each '+plan.tileRows+' × '+plan.tileCols+' tile includes an extra bin on all sides.':
    lineJob?' Includes one neighboring trace per side in the sample buffer.':'')+' Excludes source, previous result, margins and workspace.'
 }
 $('floorField').hidden=kind<5||kind>6
 $('spectralHelp').textContent=kind===13?
  'Cosine phase at the center sample (±180°). Incomplete windows, gaps and weak coefficients are blank. The magnitude must exceed 0.1% of the Hann-weighted absolute sum.':
  'Peak amplitude at the selected bin. A centered Hann window must fit inside the trace. Edges and windows containing missing samples stay blank.'
 if(kind===12||kind===13)spectralSettings()
 $('filterTools').hidden=windowed
 if(!windowed)previewFilter()
 $('attributeHelp').textContent=selected===16?
  'Gain is relative to full-trace RMS normalization. Output amplitude can exceed the gain limit. Set the limit to zero to disable it. Missing centers remain blank.':lineAttribute(selected)?
  (volume?'Along each inline in crossline order. ':'In original file order. ')+
  'Requires both neighbors. Ends stay blank. '+(selected===19?
   'One minus line semblance. Dip, noise and polarity changes can also give high values.':
   'Values near 1 indicate similar waveforms. No dip correction.'):selected===18?
  'One minus 3 × 3 semblance. High values indicate change, including dip, noise or polarity reversals. Zero energy stays blank.':kind===7?
  'RMS uses the square root of mean squared amplitude. Gates shorten at trace ends. Missing samples are skipped and missing centers stay blank.':kind===11?
  'The 3 × 3 neighborhood includes the center. Missing bins and bins outside the loaded grid reduce the count. A sample is complete when all occupied bins are finite at that position. Zero energy stays blank. No dip correction.':
  'Centered windows shorten at the ends. Missing samples are omitted and missing centers stay blank. Energy is the sum of squares.'
}
function filterWeights(size,dt,opt){
 if(!opt.low&&!opt.high&&!opt.notch)return null
 const weights=new Float64Array(Math.floor(size/2)+1)
 for(let k=0;k<weights.length;k++){
  const f=k*1000/(dt*size)
  const distance=Math.max(0,opt.low-f,opt.high?f-opt.high:0)
  weights[k]=opt.notch&&Math.abs(opt.notch-f)<opt.band/2?0:
   !distance?1:distance<opt.taper ? 0.5+0.5*Math.cos(Math.PI*distance/opt.taper):0
 }
 return weights
}
function analyticWorkspace(n){
 const size=2**Math.ceil(Math.log2(n))
 return {real:new Float64Array(size),imag:new Float64Array(size),weights:new Map()}
}
// Analytic signal on each contiguous run. Never bridge nulls in the FFT or phase derivative.
function analyticVolume(values,n,dt,opt,detail=null,out=new Float32Array(values.length),scratch=analyticWorkspace(n)){
 const {real,imag,weights}=scratch
 out.fill(NaN)
 const theta=opt.phase*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta),turn=2*Math.PI
 for(let base=0;base<values.length;base+=n){
  let power=0,count=0,start=base
  while(start<base+n){
   if(!Number.isFinite(values[start])){start++;continue}
   let end=start,sum=0,peak=0
   while(end<base+n&&Number.isFinite(values[end])){
    const v=values[end++]
    sum+=v;peak=Math.max(peak,Math.abs(v))
   }
   const len=end-start,m=2**Math.ceil(Math.log2(len))
   const r=real.subarray(0,m),im=imag.subarray(0,m)
   im.fill(0);r.fill(0,len)
   const mean=opt.dc?sum/len:0
   for(let k=0;k<len;k++)r[k]=values[start+k]-mean
   fft(r,im)
   if(!weights.has(m))weights.set(m,filterWeights(m,dt,opt))
   const w=weights.get(m)
   for(let k=0;k<=m/2;k++){
    const g=w?w[k]:1,a=r[k],b=im[k]
    if(k===0||k===m/2){r[k]=g*c*a;im[k]=0}
    else{r[k]=2*g*(c*a-s*b);im[k]=2*g*(s*a+c*b)}
   }
   r.fill(0,Math.floor(m/2)+1);im.fill(0,Math.floor(m/2)+1)
   fft(r,im,true)
   const angles=detail||opt.attr>=5
   let max=0
   if(angles)for(let k=0;k<len;k++)max=Math.max(max,Math.hypot(r[k],im[k]))
   const threshold=Math.max(peak*1e-10,max*(opt.phaseFloor??1)/100)
   let previous=NaN,increment=NaN
   for(let k=0;k<len;k++){
    const i=start+k,env=Math.hypot(r[k],im[k])
    if(opt.attr<=4){
     const v=opt.attr===3?im[k]:env
     out[i]=v;power+=v*v;count++
    }
    if(!angles)continue
    const phase=env>threshold?Math.atan2(im[k],r[k]):NaN
    if(detail){detail.real[i]=r[k];detail.envelope[i]=env;detail.quad[i]=im[k];detail.phase[i]=phase*180/Math.PI}
    if(opt.attr===5)out[i]=phase*180/Math.PI
    // Wrap adjacent steps separately so tones above half Nyquist retain their sign.
    let step=phase-previous
    step-=turn*Math.round(step/turn)
    if(Math.abs(Math.abs(step)-Math.PI)<1e-7)step=NaN
    if(k>=2){
     const hz=(increment+step)*1000/(2*turn*dt)
     if(opt.attr===6)out[i-1]=hz
     if(detail)detail.frequency[i-1]=hz
    }
    previous=phase;increment=step
   }
   if(opt.attr<=4&&opt.agc){
    out.set(windowAttribute(out.subarray(start,end),len,{attr:7,radius:Math.min(len-1,opt.agc),agcMode:true}),start)
   }
   start=end
  }
  if(opt.attr<=4&&(opt.timeGain||opt.rms&&!opt.agc)){
   const div=opt.rms&&!opt.agc?Math.sqrt(power/count)||1:1
   for(let k=0;k<n;k++)out[base+k]=out[base+k]/div*(1+k*dt/1000)**opt.timeGain
  }
 }
 return out
}
function transform(values,n,dt,opt){
 if(opt.attr>=14)return slopeVolume(values,n,opt)
 if(opt.attr>=12)return spectralVolume(values,n,opt)
 if(opt.attr>=7)return windowAttribute(values,n,opt)
 if(opt.attr>=3)return analyticVolume(values,n,dt,opt)
 const out=new Float32Array(values.length),size=2**Math.ceil(Math.log2(n)),r=new Float64Array(size),im=new Float64Array(size),power=new Float64Array(n+1)
 // Reuse frequency weights across all traces in this worker job.
 const weights=filterWeights(size,dt,opt)
 for(let base=0;base<values.length;base+=n){
  r.fill(0);im.fill(0);let avg=0
  for(let k=0;k<n;k++)avg+=r[k]=Number.isFinite(values[base+k])?values[base+k]:0
  if(opt.dc)for(let k=0;k<n;k++)r[k]-=avg/n
  if(opt.low||opt.high||opt.notch||opt.phase){
   fft(r,im)
   for(let k=0;k<size;k++){
    let sgn=k>size/2?-1:1,theta=sgn*opt.phase*Math.PI/180
    let gain=weights?weights[Math.min(k,size-k)]:1
    let tmp=r[k];r[k]=gain*(tmp*Math.cos(theta)-im[k]*Math.sin(theta));im[k]=gain*(tmp*Math.sin(theta)+im[k]*Math.cos(theta))
   }
   fft(r,im,true)
  }
  for(let k=0;k<n;k++){
   let v=r[k]
   switch(opt.attr){
    case 1:v=k?(r[k]-r[k-1])*1000/dt:0;break
    case 2:v=(k?out[base+k-1]:0)+r[k]*dt/1000;break
   }
   out[base+k]=v;power[k+1]=power[k]+v*v
  }
  const div=!opt.agc&&opt.rms?Math.sqrt(power[n]/n)||1:1
  for(let k=0;k<n;k++){
   out[base+k]=Number.isFinite(values[base+k])?out[base+k]/div:NaN
  }
 }
 const result=opt.agc?windowAttribute(out,n,{attr:7,radius:Math.min(n-1,opt.agc),agcMode:true}):out
 if(opt.timeGain)for(let i=0;i<result.length;i++)result[i]*=(1+i%n*dt/1000)**opt.timeGain
 return result
}
// Worker-only RMS. Whole traces per tile keep window edges independent of transfers.
function rmsChecks(){
 return {tiles:0,finite:0,blank:0,tolerance:1e-5,maxRelative:null,maxAbsolute:null,worst:null}
}
// Standalone computation and the transferable batch worker share one kernel.
async function computeRMS(values,n,radius,progress,minValid=0){
 const capacity=Math.min(values.length,Math.floor(262144/n)*n)
 const gpu=await openRmsDevice(capacity,n,radius,minValid)
 try{
  const result=new Float32Array(values.length),checks=rmsChecks()
  for(let offset=0;offset<values.length;offset+=capacity){
   const data=values.subarray(offset,offset+capacity)
   await gpu.run(data,result,offset,checks)
   progress(Math.floor(100*(offset+data.length)/values.length))
  }
  return {result,engine:gpu.engine,checks}
 }finally{gpu.close()}
}
async function openRmsDevice(capacity,n,radius,minValid){
 const tile=262144
 if(n>tile||radius>64)throw Error('window or trace exceeds WebGPU limits')
 if(!navigator.gpu)throw Error('WebGPU unavailable')
 const adapter=await navigator.gpu.requestAdapter()
 if(!adapter)throw Error('no WebGPU adapter')
 const info=adapter.info||{}
 const software=info.isFallbackAdapter||/swiftshader|llvmpipe|software|warp/i.test([info.architecture,info.description].join(' '))
 const engine=software?'WebGPU software':'WebGPU · hardware unverified'
 const device=await adapter.requestDevice()
 let lost=false
 device.lost.then(()=>{lost=true})
 try{
  const bytes=capacity*4,usage=GPUBufferUsage
  device.pushErrorScope('validation')
  const input=device.createBuffer({size:bytes,usage:usage.STORAGE|usage.COPY_DST})
  const output=device.createBuffer({size:bytes,usage:usage.STORAGE|usage.COPY_SRC})
  const staging=device.createBuffer({size:bytes,usage:usage.MAP_READ|usage.COPY_DST})
  // Inspect IEEE bits before conversion. WGSL arithmetic can assume finite operands.
  const module=device.createShaderModule({code:`
   @group(0) @binding(0) var<storage, read> src: array<u32>;
   @group(0) @binding(1) var<storage, read_write> dst: array<u32>;
   @compute @workgroup_size(128)
   fn rms(@builtin(global_invocation_id) id: vec3<u32>){
    let i=id.x;
    if(i>=arrayLength(&src)){return;}
    if((src[i]&0x7fffffffu)>=0x7f800000u){dst[i]=0x7fc00000u;return;}
    let z=i%${n}u;
    let start=i-min(z,${radius}u);
    let stop=i+min(${n}u-z,${radius+1}u);
    var power=0.0;
    var count=0u;
    for(var k=start;k<stop;k++){
     let word=src[k];
     if((word&0x7fffffffu)<0x7f800000u){
      let v=bitcast<f32>(word);
      power+=v*v;
      count++;
     }
    }
    if(count*100u<(stop-start)*${minValid}u){dst[i]=0x7fc00000u;return;}
    dst[i]=bitcast<u32>(sqrt(power/f32(count)));
   }`})
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'rms'}})
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
   {binding:0,resource:{buffer:input}},{binding:1,resource:{buffer:output}}]})
  if(await device.popErrorScope())throw Error('WebGPU setup failed')
  async function run(data,result,offset,checks){
   if(lost)throw Error('WebGPU device lost')
   for(let k=0;k<data.length;k++){
    const a=Math.abs(data[k])
    if(Number.isFinite(a)&&a!==0&&(a<1e-16||a>1e16))throw Error('amplitude outside safe GPU range')
   }
   device.pushErrorScope('validation')
   device.queue.writeBuffer(input,0,data)
   const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass()
   pass.setPipeline(pipeline);pass.setBindGroup(0,group)
   pass.dispatchWorkgroups(Math.ceil(data.length/128));pass.end()
   encoder.copyBufferToBuffer(output,0,staging,0,data.byteLength)
   device.queue.submit([encoder.finish()])
   await staging.mapAsync(GPUMapMode.READ,0,data.byteLength)
   result.set(new Float32Array(staging.getMappedRange(0,data.byteLength)),offset)
   staging.unmap()
   if(await device.popErrorScope()||lost)throw Error('WebGPU dispatch failed')
   // Only commit checks after the whole tile passes. Short tiles use
   // unique probes and include the first and last samples.
   const probes=Math.min(17,data.length),next={...checks}
   const stride=(data.length-2)/Math.max(1,probes-2)
   for(let j=0;j<probes;j++){
    // Avoid repeatedly sampling the last column on power-of-two grids.
    // Pick one point in each disjoint interior stratum.
    const i=j===0?0:j===probes-1?data.length-1:1+Math.floor(stride*(j-1+(j*7%17)/17))
    const z=i%n
    let energy=0,count=0
    const start=i-Math.min(z,radius),stop=i+Math.min(n-z-1,radius)
    for(let k=start;k<=stop;k++){
     if(Number.isFinite(data[k])){energy+=data[k]**2;count++}
    }
    const value=result[offset+i]
    if(!Number.isFinite(data[i])||count*100<minValid*(stop-start+1)){
     if(!Number.isNaN(value))throw Error('WebGPU reference check failed')
     next.blank++
     continue
    }
    const reference=Math.sqrt(energy/count),delta=Math.abs(value-reference)
    if(!(delta<=next.tolerance*reference))throw Error('WebGPU reference check failed')
    const relative=reference?delta/reference:0
    if(!next.worst||relative>next.maxRelative){
     next.maxRelative=relative
     next.worst={traceIndex:Math.floor((offset+i)/n),sample:z,reference,value}
    }
    next.maxAbsolute=Math.max(next.maxAbsolute??0,delta)
    next.finite++
   }
   Object.assign(checks,next)
   checks.tiles++
  }
  return {engine,run,close:()=>device.destroy()}
 }catch(error){device.destroy();throw error}
}
// Finite centers with a blank result failed coverage. In the accepted
// input range even one nonzero sample gives a normal float32 mean square.
function classifyRmsTile(data,result,offset,{flags,gateQC}){
 for(let k=0;k<data.length;k++){
  const i=offset+k,v=result[i]
  if(!Number.isFinite(data[k])){
   if(!Number.isNaN(v))throw Error('Invalid WebGPU output')
   gateQC.missing++;continue
  }
  if(v>0&&Number.isFinite(v))continue
  if(v!==0&&!Number.isNaN(v))throw Error('Invalid WebGPU output')
  flags[i>>>2]|=(v===0?2:3)<<((i&3)*2)
  if(v===0)gateQC.zero++
  else gateQC.lowCoverage++
 }
}
// One worker owns the pending output. Each message returns the same input
// storage for reuse. A line tile has one extra trace at either end.
async function startTraceBatches({data}){
 try{
  const {n,total,dt,opt,percentile}=data,plan=opt.batch
  const result=new Float32Array(total)
  const slope=opt.attr>=14,spectral=opt.attr===12||opt.attr===13,windowed=opt.attr>=7&&opt.attr<=11
  const span=2*opt.radius+1,coeff=spectral?hannWeights(opt):null
  const scratch=opt.attr<7?analyticWorkspace(n):null
  const workspace=slope?{scores:new Float64Array((2*opt.lag+1)*256)}:windowed?{top:new Float64Array(span),bottom:new Float64Array(span),count:new Uint32Array(span)}:null
  if(windowed||spectral||slope)result.fill(NaN)
  if(slope)opt.slopeQC={neighbors:0,edges:0,invalid:0,weak:0,limit:0,ambiguous:0,flat:0}
  if(spectral)opt.spectralQC={edges:0,gaps:0,weak:0,overflow:0}
  let gpu,engine='CPU'
  const checks=opt.webgpu?rmsChecks():null
  if(opt.mapGates){
   // Two bits per loaded sample, in source order. Missing centers are
   // recovered from the immutable input and take precedence over coverage.
   opt.flags=new Uint8Array(Math.ceil(total/4))
   opt.gateQC={missing:0,lowCoverage:0,zero:0,limited:0}
  }
  if(opt.agcMode)opt.gainQC={limitedSamples:0,limitedTraces:0,zeroRmsSamples:0}
  if(opt.margins)opt.margin=await readMargins(opt.margins,opt.width,n,total/n)
  const positions=plan.positions??total/n
  let done=0,ordinal=0
  async function batch({data:{buffer,indices}}){
   try{
    const tile=plan.tileRows?volumeTile(plan,ordinal++):null
    const length=tile?tile.rows*tile.cols:Math.min(plan.traces,positions-done)
    if(length<=0||buffer.byteLength!==plan.bufferBytes)throw Error('Incomplete trace batch.')
    if(opt.webgpu){
     try{
      if(!gpu)gpu=await openRmsDevice(buffer.length,n,opt.radius,opt.minValid)
      engine=gpu.engine;checks.adapter=engine
      const data=buffer.subarray(0,length*n)
      await gpu.run(data,result,done*n,checks)
      if(opt.flags)classifyRmsTile(data,result,done*n,opt)
     }catch(error){
      gpu?.close();gpu=null
      // Restart at trace zero, reusing the pending output. Never publish
      // mixed-engine values or flags, even after a late device failure.
      engine='CPU fallback';opt.webgpu=false
      const reason=error.message
      checks.fallback=['window or trace exceeds WebGPU limits','WebGPU unavailable','no WebGPU adapter',
       'amplitude outside safe GPU range','WebGPU device lost','WebGPU reference check failed',
       'WebGPU setup failed','WebGPU dispatch failed','Invalid WebGPU output'].includes(reason)?reason:'WebGPU execution failed'
      result.fill(NaN)
      if(opt.flags){
       opt.flags.fill(0)
       for(const key in opt.gateQC)opt.gateQC[key]=0
      }
      done=0
      postMessage({buffer,done,fallback:checks.fallback},[buffer.buffer])
      return
     }
    }else if(spectral){
     spectralVolume(buffer.subarray(0,length*n),n,opt,result.subarray(done*n,(done+length)*n),coeff)
    }else if(windowed||slope){
     if(indices?.byteLength!==plan.indexBytes)throw Error('Missing trace positions.')
     if(slope)slopeVolume(buffer,n,opt,{result,indices,tile,scores:workspace.scores})
     else windowAttribute(buffer,n,opt,{result,indices,first:done,length,tile,traceCount:total/n,workspace})
    }else{
     analyticVolume(buffer.subarray(0,length*n),n,dt,opt,null,result.subarray(done*n,(done+length)*n),scratch)
    }
    done+=length
    if(done===positions){
     const transfer=[result.buffer],margin=opt.margin
     if(margin)transfer.push(margin.samples.buffer)
     const threshold=opt.attr===5||opt.attr===13?180:percentClip(result,percentile)
     if(opt.flags)transfer.push(opt.flags.buffer)
     gpu?.close()
     postMessage({result,engine,checks,margin,threshold,flags:opt.flags,gateQC:opt.gateQC,gainQC:opt.gainQC,slopeQC:opt.slopeQC,spectralQC:opt.spectralQC},transfer)
    }else postMessage({buffer,indices,done},indices?[buffer.buffer,indices.buffer]:[buffer.buffer])
   }catch(error){postMessage({failure:error.message})}
  }
  onmessage=batch
  batch({data})
 }catch(error){postMessage({failure:error.message})}
}
// Include a one-bin ring, even when a single 3 × 3 aperture exceeds 2 MiB.
// Use the spare capacity along the longer axis on narrow grids.
function volumeBatchPlan(d,grid,width,marginBytes=0){
 const height=grid.length/width,bytes=d.n*4,capacity=Math.max(9,Math.floor(2**21/bytes))
 const side=Math.floor(Math.sqrt(capacity))-2
 const tileCols=Math.min(width,Math.floor(capacity/(Math.min(height,side)+2))-2)
 const tileRows=Math.min(height,Math.floor(capacity/(tileCols+2))-2)
 const slots=(tileCols+2)*(tileRows+2)
 return {width,height,tileCols,tileRows,traces:tileCols*tileRows,positions:grid.length,unit:'bins',
  batches:Math.ceil(width/tileCols)*Math.ceil(height/tileRows),neighborsPerSide:1,
  bufferBytes:slots*bytes,indexBytes:slots*4,marginBytes,resultBytes:d.count*bytes}
}
function volumeTile(plan,i){
 const {width,height,tileCols,tileRows}=plan,across=Math.ceil(width/tileCols)
 const x=i%across*tileCols,y=Math.floor(i/across)*tileRows
 return {x,y,cols:Math.min(tileCols,width-x),rows:Math.min(tileRows,height-y),pitch:tileCols+2}
}
function fillVolumeTile(tile,buffer,indices,d,opt){
 const {grid,width,batch}=opt
 for(let dy=-1;dy<=tile.rows;dy++){
  const y=tile.y+dy
  for(let dx=-1;dx<=tile.cols;dx++){
   const x=tile.x+dx,slot=(dy+1)*tile.pitch+dx+1
   indices[slot]=-1
   if(x<0||x>=width)continue
   if(y<0||y>=batch.height){
    // Source rows retain file order, including descending crosslines.
    const m=opt.margins,row=m&&adjoiningRow(m,y<0)
    if(row!=null)indices[slot]=d.count+m.rows.indexOf(row)*width+grid[x]%width
    continue
   }
   const id=grid[y*width+x]
   indices[slot]=id
   if(id>=0)buffer.set(d.values.subarray(id*d.n,(id+1)*d.n),slot*d.n)
  }
 }
}
function traceBatchPlan(d,line=false,grid=null,webgpu=false){
 const bytesPerTrace=d.n*Float32Array.BYTES_PER_ELEMENT
 const positions=grid?grid.length:d.count,extra=line?2:0
 const budget=webgpu?2**20:2**21
 const traces=Math.min(positions,Math.max(1,Math.floor(budget/bytesPerTrace)-extra))
 const plan={traces,batches:Math.ceil(positions/traces),bufferBytes:(traces+extra)*bytesPerTrace,resultBytes:d.count*bytesPerTrace}
 if(line)Object.assign(plan,{positions,unit:grid?'bins':'traces',neighborsPerSide:1,indexBytes:(traces+extra)*Int32Array.BYTES_PER_ELEMENT})
 return plan
}
function batchMemory(bytes){
 return bytes>=1048576?(bytes/1048576).toFixed(2)+' MiB':Math.ceil(bytes/1024)+' KiB'
}
function submitTraceBatches(worker,d,dt,opt,fail,percentile){
 const plan=opt.batch,source=d.values,positions=plan.positions??d.count
 if(source.length!==d.n*d.count)throw Error('The loaded sample count changed.')
 const meter=$('batchProgress'),pause=$('pauseProcessing'),counter=$('batchCount')
 const format=x=>x.toLocaleString('en-US')
 let done=0,paused=false,waiting=null,ordinal=0,expected=0,started=false
 let engine=opt.webgpu?'WebGPU':'CPU'
 function status(){
  const state=paused?(waiting?'Paused':'Pausing'):engine
  if($('batchState').textContent!==state)$('batchState').textContent=state
  meter.value=done
  counter.textContent=format(done)+' / '+format(positions)+' '+(plan.unit||'traces')
  $('batchPercent').textContent=Math.floor(100*done/positions)+'%'
  pause.textContent=paused?'Resume':'Pause'
  pause.disabled=expected>=positions&&!waiting
 }
 function send({buffer,indices}){
  if(worker!==processor)return
  if(d!==D||d.values!==source)return fail('Survey changed.')
  if(plan.tileRows){
   const tile=volumeTile(plan,ordinal++)
   expected=done+tile.rows*tile.cols
   fillVolumeTile(tile,buffer,indices,d,opt)
  }else if(indices){
   // Missing slots keep their position. The worker checks all three IDs
   // before reading samples, so stale storage cannot fill a gap.
   for(let i=0;i<indices.length;i++){
    const cell=done+i-1
    const id=cell<0||cell>=positions?-1:opt.grid?opt.grid[cell]:cell
    indices[i]=id
    if(id>=0)buffer.set(source.subarray(id*d.n,(id+1)*d.n),i*d.n)
   }
  }else{
   const start=done*d.n
   buffer.set(source.subarray(start,start+buffer.length))
  }
  if(!plan.tileRows)expected=Math.min(positions,done+plan.traces)
  const message={buffer,indices}
  if(!started)Object.assign(message,{n:d.n,total:source.length,dt,percentile,opt:{...opt,grid:null}})
  started=true
  worker.postMessage(message,indices?[buffer.buffer,indices.buffer]:[buffer.buffer])
 }
 function advance(data){
  if(data.fallback&&opt.webgpu&&engine==='WebGPU'){
   expected=0;engine='CPU retry'
  }
  if(data.done!==expected||data.buffer.byteLength!==plan.bufferBytes||
     data.indices?.byteLength!==plan.indexBytes)return fail('Unexpected trace batch.')
  done=data.done
  if(paused)waiting=data
  else send(data)
  status()
 }
 pause.onclick=()=>{
  paused=!paused
  if(!paused&&waiting){
   const buffer=waiting
   waiting=null
   try{send(buffer)}catch(error){fail(error.message);return}
  }
  status()
 }
 $('batchLabel').textContent=attributeNames[opt.agcMode?16:opt.line?(opt.discontinuity?19:17):opt.discontinuity?18:opt.attr]
 pause.hidden=plan.batches===1
 meter.max=positions
 meter.setAttribute('aria-label','Completed '+(plan.unit||'traces'))
 $('batchMonitor').hidden=false
 status()
 send({buffer:new Float32Array(plan.bufferBytes/4),indices:plan.indexBytes?new Int32Array(plan.indexBytes/4):null})
 return advance
}
async function runTransform({data}){
 try{
  const [values,n,dt,opt]=data
  if(opt.margins)opt.margin=await readMargins(opt.margins,opt.width,n,values.length/n)
  const result=transform(values,n,dt,opt)
  if(opt.attr===14)delete opt.margin
  const transfer=[result.buffer]
  if(opt.margin)transfer.push(opt.margin.samples.buffer)
  postMessage({result,engine:'CPU',margin:opt.margin},transfer)
 }catch(error){postMessage({failure:error.message})}
}
function stopProcessor(){
 processor?.terminate()
 processor=null
 $('batchMonitor').hidden=true
 $('pauseProcessing').onclick=null
 $('cancelProcessing').hidden=true
}
let processor=null,originalClip=1,newClip=1
// Validate in original record order, retaining only the first bin and increments.
function rmsGridTracker(mapping,little,su,rev,dt,total){
 const [il,xl]=mapping
 let y,x,dx,dy=1,width=0,origin,step
 function accept(block,p,i){
  const line=block.getInt32(p+il-1,little),bin=block.getInt32(p+xl-1,little)
  const scale=su||!rev?1:block.getInt16(p+214,little)
  const delay=block.getInt16(p+108,little)*(scale<0?-1/scale:scale||1)
  const interval=block.getUint16(p+116,little)/1000||dt
  if(!i){y=line;x=bin;origin=delay;step=interval}
  if(!(interval>0)||interval!==step||dt&&Math.abs(dt-interval)>1e-9||delay!==origin)
   throw Error('Inconsistent or missing timing at source trace '+(i+1))
  if(block.getInt32(p+36,little))throw Error('Nonzero offset at source trace '+(i+1)+'. Use flat export.')
  if(i===1)dx=bin-x
  if(!width&&line!==y){width=i;dy=line-y}
  const row=width?Math.floor(i/width):0,col=width?i%width:i
  if(i&&(!dx||width===1||line!==y+row*dy||bin!==x+col*dx))
   throw Error('Irregular grid at source trace '+(i+1)+'. Use flat export.')
 }
 function finish(){
  const cols=width||total,rows=total/cols
  if(!Number.isInteger(rows)||cols<2)throw Error('Incomplete grid. Use flat export.')
  return {horizontal:rows===1?[cols]:[rows,cols],inline:[y,dy],crossline:[x,dx],vertical:[origin,step,'ms']}
 }
 return {accept,finish}
}
function rmsOutputAxes(grid,first,last){
 const [origin,step,unit]=grid.vertical
 const start=origin+first*step
 if(!Number.isFinite(start+(last-first)*step)||start+step<=start)throw Error('Invalid vertical axis')
 return {schema:'seis3d.axes.v1',shape:[...grid.horizontal,last-first+1],
  inline:grid.inline,crossline:grid.crossline,vertical:[start,step,unit]}
}
// Export by original record, independently of display filters, gain and processing.
const coverageError='Minimum valid samples must be a whole percentage from 0 to 100.'
function gateCoverage(){
 const field=$(kernelFor(num('attr'))===11?'minComplete':'rmsCoverage'),value=field.valueAsNumber
 return Number.isInteger(value)&&value>=0&&value<=100?value:null
}
function describeCoverage(){
 const pct=gateCoverage(),r=num('windowRadius')
 if($('warning').textContent===coverageError&&pct!==null)warn('')
 const width=Math.min(D.n,2*r+1)
 $('coverageNote').textContent=pct===null?'Enter a whole percentage from 0 to 100.':
  !Number.isInteger(r)||r<0||r>=D.n||!$('windowRadius').value?'Check the radius.':
  'Require '+Math.max(1,Math.ceil(width*pct/100))+' of '+width+(kernelFor(num('attr'))===11?' complete':' valid')+' samples in the widest gate. At trace ends the percentage applies to the shorter gate.'
}
function rmsFilePanel(){
 const minValid=gateCoverage()
 if(minValid===null)return warn(coverageError)
 const d=D,radius=num('windowRadius')
 if(!Number.isInteger(radius)||radius<0||radius>=d.n||radius>65535||!$('windowRadius').value)
  return warn('Check the RMS radius. File export supports 0 to '+Math.min(65535,d.n-1)+' samples.')
 const direct=typeof window.showSaveFilePicker==='function'
 const axes=d.options?.axes
 const sort=d.bin?new DataView(d.bin).getInt16(28,d.little):0
 const eligible=d.shape?!!axes:!d.gatherOnly&&(d.gridConfirmed||sort===4)&&
  (!d.su||validMap(d.mapping))&&![5,6,7].includes(sort)&&!d.options?.interval&&!timingIssue&&!d.intervalConflicts
 const mapping=d.shape?null:d.mapping||[189,193]
 panel('Original file · Window RMS',`
 <div class=scopeLine><strong>${d.total.toLocaleString('en-US')} source traces</strong> All original records · CPU · Float32</div>
 <h3>Output samples</h3>
 <div class=fields>${input('rmsFirst','First sample',0,1)}${input('rmsLast','Last sample',d.n-1,1)}</div>
 <p>Zero-based, inclusive. Radius ${radius} samples. Minimum valid ${minValid}%. Windows can use samples outside the output range but stop at trace ends. Missing centers stay blank.</p>
 <label><input type=checkbox id=rmsGrid ${eligible?'':'disabled'}> Preserve survey grid and vertical axis</label>
 <p id=rmsGridHelp></p><p id=rmsSize></p>
 <small>Original file order. Excludes filters, edits, trace headers and world coordinates. Save the companion JSON to retain the sample range and trace mapping.</small>
 <p>${direct?'Choose a new, empty NPY file. Existing data files are protected.':'This browser supports downloads up to 32 MiB here. For larger outputs use a desktop browser with local file writing.'}</p>
 <progress hidden id=rmsProgress max="${d.total}" style="width:100%"></progress>
 <p role=status id=rmsStatus></p>
 <div class=actions><button id=rmsCancel hidden>Cancel export</button><button id=rmsMeta hidden>Save JSON</button><button id=rmsWrite class=primary>${direct?'Write NPY…':'Download NPY'}</button></div>`)
 const first=$('rmsFirst'),last=$('rmsLast'),button=$('rmsWrite'),bar=$('rmsProgress'),status=$('rmsStatus'),cancel=$('rmsCancel'),meta=$('rmsMeta')
 const grid=$('rmsGrid')
 const current=()=>lab.open&&status.isConnected&&D===d
 function settings(){
  meta.hidden=true;button.disabled=true;status.textContent=''
  const preserve=eligible&&grid.checked
  $('rmsGridHelp').textContent=preserve?
   (d.shape?'Preserve annotated array axes.':'Verify all source bins and timing. Crosslines must vary fastest, with zero offsets.')+' Reopen the NPY and matching .npy.json together.':
   eligible?'Flat trace × sample output. Physical axes omitted.':'Flat export only. Use annotated NPY or verify stacked geometry and uniform timing in Survey scan.'
  const a=first.valueAsNumber,b=last.valueAsNumber
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<a||b>=d.n){
   $('rmsSize').textContent='Enter ordered sample indices from 0 to '+(d.n-1);return
  }
  const shape=[d.total,b-a+1],header=npHeader(shape),size=header.length+4*d.total*shape[1]
  $('rmsSize').textContent=shape.join(' × ')+' · '+(size/1048576).toFixed(2)+' MiB'
  if(!Number.isSafeInteger(size)||!direct&&size>33554432)return
  button.disabled=false
  return {a,b,shape,header,size,preserve}
 }
 grid.onchange=first.oninput=last.oninput=settings
 settings()
 button.onclick=async()=>{
  const spec=settings()
  if(!spec)return
  const {a,b,shape,header,size,preserve}=spec
  let pair,filename
  const name='rms-r'+radius+'-samples-'+a+'-'+b+'.npy'
  let sink,job,canceled=false,rejectJob,completed=0,bytes=0,finalizing=false
  const chunks=[]
  const check=()=>{if(!current()||canceled)throw Error('Export canceled')}
  const abort=()=>{
   if(finalizing)return
   canceled=true;job?.terminate();rejectJob?.(Error('Export canceled'))
  }
  const closed=()=>{if(!current())abort()}
  const write=async data=>{
   check()
   if(sink)await sink.write(data)
   else chunks.push(new Blob([data]))
   bytes+=data.byteLength
   check()
  }
  filename=name
  grid.disabled=button.disabled=first.disabled=last.disabled=true
  lab.addEventListener('close',closed)
  try{
   if(direct){
    const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'NumPy',accept:{'application/octet-stream':['.npy']}}]})
    check()
    filename=handle.name
    if(preserve&&!/\.npy$/i.test(filename))throw Error('Choose a filename ending in .npy')
    if((await handle.getFile()).size)throw Error('Choose a new empty file. Existing data was left unchanged.')
    check()
    sink=await handle.createWritable()
   }
   await write(header)
   cancel.hidden=bar.hidden=false;bar.value=0;cancel.onclick=abort
   status.textContent='Reading original traces…'
   job=decodeJob()
   const verified=await new Promise((resolve,reject)=>{
    rejectJob=reject
    job.onerror=e=>reject(Error(e.message||'Reader stopped'))
    job.onmessage=async({data})=>{
     try{
      check()
      if(data.error)throw Error(data.error)
      if(data.finished)return resolve(data.grid)
      if(!data.rmsBlock)return
      if(data.base!==completed||data.rmsBlock.length!==(data.end-completed)*shape[1])throw Error('Unexpected RMS block')
      await write(data.rmsBlock)
      completed=data.end;bar.value=completed
      status.textContent=completed.toLocaleString('en-US')+' of '+d.total.toLocaleString('en-US')+' traces'
      job.postMessage('next')
     }catch(e){reject(e)}
    }
    job.postMessage({f:d.source,options:d.options,stream:{a,b,radius,minValid,mapping:preserve?mapping:null,n:d.n,start:d.start,stride:d.stride,total:d.total}})
   })
   check()
   if(completed!==d.total||bytes!==size)throw Error('Incomplete RMS output')
   if(preserve){
    pair=rmsOutputAxes(d.shape?{...axes,horizontal:d.shape.slice(0,-1)}:verified,a,b)
    const replacement=npHeader(pair.shape)
    if(replacement.length!==header.length||pair.shape.slice(0,-1).reduce((v,k)=>v*k,1)!==completed)
     throw Error('Output shape mismatch')
    // The actual row width is only known after source verification. Replace the header before commit.
    if(sink)await sink.write({type:'write',position:0,data:replacement})
    else chunks[0]=new Blob([replacement])
    check()
   }
   finalizing=true;cancel.hidden=true;status.textContent='Finalizing…'
   if(sink)await sink.close()
   else download(new Blob(chunks),name)
   sink=null
   status.textContent=(direct?'Written':'Download prepared')+' · '+completed.toLocaleString('en-US')+' traces · '+bytes.toLocaleString('en-US')+' bytes'
   if(pair){
    const [z,step,unit]=pair.vertical
    status.textContent+=' · '+pair.shape.join(' × ')+' · start '+z+' '+unit+' · step '+step+' '+unit
   }
   meta.textContent=pair?'Save axes JSON':'Save JSON'
   meta.hidden=false
   const provenance={
    schema:'seis3d.rms.v1',source:d.source.name,sourceBytes:d.source.size,shape,dtype:'<f4',
    firstSourceTrace:1,traceStep:1,firstSample:a,lastSample:b,sampleStep:1,radius,minValidPercent:minValid,
    edges:'truncate at trace boundaries',missing:'omit nonfinite samples, preserve missing centers'
   }
   if(pair)provenance.shape=pair.shape
   const record=pair?{...pair,rms:provenance}:provenance
   meta.onclick=()=>download(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}),filename+(pair?'.json':'.rms.json'))
  }catch(e){
   if(sink)await sink.abort().catch(()=>{})
   status.textContent=canceled||e.name==='AbortError'?'Export canceled. No result committed.':'Export stopped · '+e.message
  }finally{
   job?.terminate();lab.removeEventListener('close',closed)
   cancel.hidden=bar.hidden=true
   grid.disabled=!eligible
   button.disabled=first.disabled=last.disabled=false
  }
 }
}
function lineAttribute(selected){return selected===17||selected===19}
function kernelFor(selected){
 return selected===16?7:lineAttribute(selected)||selected===18?11:selected
}
// Preview the same three original traces and gate as the worker, even while
// another layer is on screen. The editor's sample never moves the survey.
function previewLine(){
 const selected=num('attr'),panel=$('linePreview')
 panel.hidden=!lineAttribute(selected)
 $('linePlot').resize?.disconnect()
 if(panel.hidden)return
 const plot=$('linePlot'),field=$('lineSample'),caption=$('lineCaption')
 const n=D.n,r=$('windowRadius').valueAsNumber,pct=gateCoverage()
 const middle=volume?B:trace,width=volume?X.length:D.count
 const ids=[-1,0,1].map(dx=>{
  const col=middle+dx
  return col<0||col>=width?-1:volume?at(col,A):col
 })
 $('lineTitle').textContent=(volume?'IL '+Y[A]:'File order')+' · Three traces · Shared scale'
 plot.hidden=true
 plot.onclick=plot.onkeydown=field.oninput=null
 const message=text=>{caption.textContent=text}
 if(D.gatherOnly||!volume&&!$('lineOrdered').checked)return message(lineOrderError)
 if(timingIssue||D.variable||width<3||volume&&!regularLine(X))return message('Check spacing and trace lengths before processing.')
 if(ids.some(j=>j<0))return message('Blank result · The center and both adjacent traces must be present on this line.')
 if(!gateSpec()||pct===null)return message('Check the gate and minimum complete percentage.')
 if(n>65536||n<2)return message('Preview requires 2–65,536 samples per trace.')
 const raw=new Float32Array(3*n)
 ids.forEach((j,i)=>raw.set(D.values.subarray(j*n,(j+1)*n),i*n))
 const values=windowAttribute(raw,n,{grid:[0,1,2],width:3,attr:11,line:true,minBins:3,
  radius:r,minValid:pct,discontinuity:selected===19}).subarray(n,2*n)
 const axis=gateAxis(),unit=axis?.unit||'sample',origin=D.depthOrigin??originTime
 const position=k=>axis?+(origin+k*axis.step).toPrecision(9):k
 const ctx=plot.getContext('2d'),left=116,span=Math.min(97,n)
 let lo=-1,dx=1
 function draw(){
  const z=field.valueAsNumber
  if(!Number.isInteger(z)||z<0||z>=n){
   plot.hidden=true
   return message('Enter a sample from 0 to '+(n-1)+'.')
  }
  plot.hidden=false
  const w=plot.clientWidth,h=plot.clientHeight,dpr=devicePixelRatio||1
  plot.width=Math.round(w*dpr);plot.height=Math.round(h*dpr);ctx.scale(dpr,dpr)
  const start=Math.max(0,z-r),end=Math.min(n-1,z+r)
  if(lo<0||z<lo||z>=lo+span)lo=Math.max(0,Math.min(n-span,z-Math.floor(span/2)))
  dx=(w-left-12)/(span-1)
  const x=k=>left+dx*(k-lo),pitch=(h-22)/4
  const hi=lo+span-1,ink=theme[4],accent=theme[6],gold=theme[7]?'#944500':'#ffbb65'
  let valid=0,peak=0
  for(let k=start;k<=end;k++)if(Number.isFinite(raw[k])&&Number.isFinite(raw[n+k])&&Number.isFinite(raw[2*n+k]))valid++
  for(let i=0;i<3;i++)for(let k=lo;k<=hi;k++){
   const v=raw[i*n+k]
   if(Number.isFinite(v))peak=Math.max(peak,Math.abs(v))
  }
  ctx.fillStyle=theme[1];ctx.fillRect(0,0,w,h)
  ctx.fillStyle=getComputedStyle(plot).getPropertyValue('--tint')
  const from=Math.max(left,x(start)-dx/2),to=Math.min(x(hi),x(end)+dx/2)
  ctx.fillRect(from,0,to-from,h-22)
  ctx.font='12px sans-serif';ctx.fillStyle=theme[5];ctx.fillText(unit,9,h-6)
  const ticks=Math.min(span-1,Math.max(1,Math.floor((w-left)/88)))
  for(let i=0;i<=ticks;i++){
   const k=lo+Math.round((span-1)*i/ticks)
   ctx.fillStyle=theme[3];ctx.fillRect(x(k),0,1,h-22)
   ctx.textAlign=i===0?'left':i===ticks?'right':'center'
   ctx.fillStyle=theme[5];ctx.fillText(position(k),x(k),h-6)
  }
  ctx.textAlign='left'
  for(let i=0;i<4;i++){
   const y=pitch*(i+.5),color=i===3?gold:i===1?accent:ink
   ctx.fillStyle=theme[3];ctx.fillRect(left,y,x(hi)-left,1)
   ctx.fillStyle=color
   ctx.fillText(i===3?(selected===19?'Discontinuity':'Semblance'):
    (volume?'XL '+X[middle+i-1]:'Trace '+sourceId(ids[i])),9,y+4,left-16)
   if(i===3){
    ctx.fillText('1',left-12,y-.43*pitch+6)
    ctx.fillText('0',left-12,y+.43*pitch)
   }
   ctx.strokeStyle=color;ctx.lineWidth=i===1||i===3?1.7:1.1;ctx.beginPath()
   let next=false
   for(let k=lo;k<=hi;k++){
    const v=i===3?values[k]:raw[i*n+k]
    if(!Number.isFinite(v)){next=false;continue}
    const py=y-.43*pitch*(i===3?2*v-1:v/(peak||1))
    ctx[next?'lineTo':'moveTo'](x(k),py);next=true
   }
   ctx.stroke()
  }
  ctx.fillStyle=ink;ctx.fillRect(x(z),0,1,h-22)
  const length=end-start+1,required=Math.max(1,Math.ceil(length*pct/100))
  const result=Number.isFinite(values[z])?values[z].toFixed(6):
   !Number.isFinite(raw[n+z])?'Blank (missing center)':valid<required?'Blank (coverage)':'Blank (zero energy)'
  message((axis?position(z)+' '+unit:'Sample '+z)+' · Gate '+start+'–'+end+' · Complete '+valid+'/'+length+' · Need '+required+
   ' · Result '+result+(start<lo||end>hi?' · Gate extends beyond plot':''))
 }
 field.oninput=draw
 plot.onclick=e=>{field.value=lo+Math.max(0,Math.min(span-1,Math.round((e.offsetX-left)/dx)));draw()}
 plot.onkeydown=e=>{
  const z=field.valueAsNumber,k={ArrowLeft:z-1,ArrowRight:z+1,Home:0,End:n-1}[e.key]
  if(!Number.isInteger(k))return
  e.preventDefault();e.stopPropagation();field.value=Math.max(0,Math.min(n-1,k));draw()
 }
 plot.resize=new ResizeObserver(()=>{
  if(plot.clientWidth&&plot.width!==Math.round(plot.clientWidth*(devicePixelRatio||1)))draw()
 })
 plot.resize.observe(plot)
 draw()
}
// Inspect original samples at a fixed survey bin. Moving the preview sample
// must not change the linked cursor, selected trace or processed layer.
function previewVolume(){
 const selected=num('attr'),panel=$('volumePreview')
 panel.hidden=!volume||selected!==11&&selected!==18
 if(panel.hidden)return
 const grid=$('volumeWaves'),field=$('volumeSample'),caption=$('volumeCaption')
 grid.replaceChildren()
 $('volumeExtent').textContent=''
 const note=message=>{caption.textContent=message}
 const z=field.valueAsNumber,r=$('windowRadius').valueAsNumber,pct=gateCoverage()
 const minimum=$('minBins').valueAsNumber,n=D.n
 if(!Number.isInteger(z)||z<0||z>=n)return note('Enter a sample from 0 to '+(n-1)+'.')
 if(timingIssue||D.variable||!regularLine(X)||!regularLine(Y))return note('Check grid spacing and sampling before processing.')
 if(!gateSpec()||pct===null||!Number.isInteger(minimum)||minimum<2||minimum>9)return note('Check the analysis window settings.')
 const start=Math.max(0,z-r),end=Math.min(n-1,z+r),length=end-start+1
 if(length>65536)return note('Preview supports gates up to 65,536 samples.')
 const margins=$('useMargins')?.checked&&inlineMargins(D)
 if(margins&&(A===0&&adjoiningRow(margins,true)!=null||A===Y.length-1&&adjoiningRow(margins,false)!=null))
  return note('Adjacent source inlines are read on Apply. Inspect this edge in the linked result.')
 const cells=[],lo=Math.max(0,z-20),hi=Math.min(n-1,z+20)
 let peak=0
 for(let y=A-1;y<=A+1;y++)for(let x=B-1;x<=B+1;x++){
  const j=x<0||x>=X.length||y<0||y>=Y.length?-1:at(x,y)
  const t=j>=0?D.values.subarray(j*n,(j+1)*n):null
  cells.push(t)
  if(t)for(let k=lo;k<=hi;k++)if(Number.isFinite(t[k]))peak=Math.max(peak,Math.abs(t[k]))
 }
 const table=document.createElement('table')
 table.setAttribute('aria-label','Original waveforms by inline and crossline, common amplitude scale')
 const header=table.insertRow()
 header.insertCell().textContent='IL / XL'
 for(let x=B-1;x<=B+1;x++)header.insertCell().textContent=X[x]??'—'
 const px=k=>100*(k-lo+.5)/(hi-lo+1)
 const first=px(Math.max(start,lo)-.5),last=px(Math.min(end,hi)+.5)
 for(let y=0;y<3;y++){
  const row=table.insertRow()
  row.insertCell().textContent=Y[A+y-1]??'—'
  for(let x=0;x<3;x++){
   const cell=row.insertCell(),t=cells[3*y+x]
   if(!t){cell.textContent='—';continue}
   if(x===1&&y===1)cell.className='centerBin'
   let path='',pen='M'
   for(let k=lo;k<=hi;k++){
    if(!Number.isFinite(t[k])){pen='M';continue}
    path+=pen+px(k).toFixed(2)+' '+(10-9*t[k]/(peak||1)).toFixed(2)
    if(pen==='M'&&(k===hi||!Number.isFinite(t[k+1])))path+='h.8'
    pen='L'
   }
   cell.title='Trace '+sourceId(at(B+x-1,A+y-1))+' · Sample '+z+' · '+(Number.isFinite(t[z])?t[z].toPrecision(6):'Missing')
   cell.innerHTML=`<svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
    <rect x="${first}" width="${last-first}" height="20" fill="var(--a)" opacity=".16"/>
    <path d="M0 10H100 M${px(z)} 0V20" stroke="var(--mut)" stroke-width=".5" vector-effect="non-scaling-stroke"/>
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="${cell.className?2:1.2}" vector-effect="non-scaling-stroke"/></svg>`
  }
 }
 grid.append(table)
 const occupied=cells.filter(Boolean),bins=occupied.length
 let complete=0,power=0,stack=0
 for(let k=start;k<=end;k++){
  let sum=0,sq=0
  for(const t of occupied){sum+=t[k];sq+=t[k]*t[k]}
  if(!bins||!Number.isFinite(sq))continue
  complete++;power+=bins*sq;stack+=sum*sum
 }
 const required=Math.max(1,Math.ceil(pct*length/100)),s=Math.max(0,Math.min(1,stack/power))
 const result=!cells[4]?'Missing bin':bins<minimum?'Below minimum bins':!Number.isFinite(cells[4][z])?'Missing center':
  complete<required?'Low coverage':!power?'Zero energy':(selected===18?1-s:s).toFixed(6)
 const axis=gateAxis(),coordinate=k=>axis?+((D.depthOrigin??originTime)+k*axis.step).toPrecision(9):k
 const position=axis?coordinate(z)+' '+axis.unit:'Sample '+z
 $('volumeExtent').textContent=coordinate(lo)+'–'+coordinate(hi)+' '+(axis?.unit||'samples')
 note(position+' · Gate '+start+'–'+end+' · Bins '+bins+'/9 · Complete '+complete+'/'+length+
  ' · Result '+result+(start<lo||end>hi?' · Gate extends beyond plot':''))
}
function regularLine(axis){
 return axis.every((v,i)=>i<2||Math.abs(v-axis[i-1]-(axis[1]-axis[0]))<1e-6)
}
function showAperture(selected){
 const el=$('aperture')
 el.hidden=kernelFor(selected)!==11
 if(el.hidden)return
 const line=lineAttribute(selected)
 if(!volume&&!line){el.textContent='A regular poststack volume is required.';return}
 const x=volume?B:trace,y=volume?A:0
 const start=line?0:-1,end=line?0:1
 const table=document.createElement('table')
 const plan=line?null:inlineMargins(D)
 const include=$('useMargins')?.checked
 table.setAttribute('aria-label','Source traces at cursor')
 const header=table.insertRow()
 header.insertCell().textContent=volume?'IL / XL':'Order'
 for(let i=-1;i<=1;i++)header.insertCell().textContent=volume?X[x+i]??'—':['Previous','Current','Next'][i+1]
 for(let j=start;j<=end;j++){
  const row=table.insertRow()
  const outside=plan&&Y[y+j]===undefined
  const adjacent=outside?adjoiningRow(plan,y+j<0):undefined
  const label=row.insertCell()
  label.textContent=volume?Y[y+j]??'—':'Trace'
  if(outside){
   label.textContent=adjacent===undefined?'Survey edge':marginLabel(adjacent)+(include?' · Adjacent':' · Excluded')
   if(adjacent!==undefined&&include)row.className='adjacentRow'
  }
  for(let i=-1;i<=1;i++){
   const k=x+i
   const id=volume?(k<0||k>=X.length?-1:at(k,y+j)):k
   const cell=row.insertCell()
   cell.textContent=id>=0&&id<D.count?sourceId(id):'—'
   if(adjacent!==undefined&&include&&k>=0&&k<X.length){
    // G maps sorted crosslines back to the source column, including descending XL.
    cell.textContent=adjacent+G[k]%X.length+1
   }
   if(!i&&!j)cell.className='centerBin'
  }
 }
 const title=document.createElement('h3')
 title.textContent='Source traces at cursor'
 el.replaceChildren(title,table)
}
// A centered gate covers 2r sample intervals and includes 2r+1 sample centers.
function gateAxis(){
 if(D.variable||timingIssue)return null
 if(D.depthStep>0)return {step:D.depthStep,unit:'m'}
 if(D.dt>0)return {step:traceStep(0),unit:'ms'}
 return null
}
function gateSpec(){
 const axis=gateAxis(),radius=$('windowRadius').valueAsNumber
 if(!Number.isInteger(radius)||radius<0||radius>=D.n||radius>2000000)return null
 const samples=2*radius+1
 return {samples,maxSamples:Math.min(samples,D.n),unit:axis?.unit||'sample',
  step:axis?.step||1,requestedSpan:axis?$('gateSpan').valueAsNumber:null,
  appliedSpan:2*radius*(axis?.step||1)}
}
function editGate(physical=false){
 const axis=gateAxis(),r=$('windowRadius'),span=$('gateSpan')
 if(physical&&axis){
  const x=span.valueAsNumber/(2*axis.step)
  // Resolve exact half steps upward despite decimal interval roundoff.
  const nearest=Math.round(x+Number.EPSILON*Math.max(1,x))
  r.value=x>=0&&nearest<D.n&&nearest<=2000000?nearest:''
 }else if(axis){
  span.value=r.value&&r.valueAsNumber>=0?+(2*r.valueAsNumber*axis.step).toPrecision(14):''
 }
 const spec=gateSpec()
 showRmsPlan()
 const out=$('gateSize')
 out.textContent=!spec?'Enter a valid radius from 0 to '+Math.min(D.n-1,2000000)+' samples.':
  spec.samples+' samples'+(axis?' · '+(+spec.appliedSpan.toPrecision(12))+' '+axis.unit+' applied at '+axis.step+' '+axis.unit+' spacing':' · Sample index only')+
  (spec.samples===1?' · Single sample':'')+
  (spec.maxSamples<spec.samples?' · Limited to '+spec.maxSamples+' on this trace':'')
 if($('warning').textContent.startsWith('Radius must be'))warn('')
 describeCoverage()
}
function drawGateTraces(c,rows,labels,agcMode,axis,coord,lo,hi,start,end,z){
  const ctx=c.getContext('2d'),left=96,span=hi-lo+1
  const w=c.clientWidth,h=c.clientHeight,dpr=devicePixelRatio||1
  if(w<=left+12)return
  c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);ctx.scale(dpr,dpr)
  const bottom=h-22,pitch=bottom/rows.length,right=w-12
  const dx=(right-left)/Math.max(1,span-1)
  const x=k=>span===1?(left+right)/2:left+dx*(k-lo)
  const [ink,muted,accent]=theme.slice(4,7),gold=theme[7]?'#944500':'#ffbb65'
  ctx.fillStyle=theme[1];ctx.fillRect(0,0,w,h)
  ctx.fillStyle=getComputedStyle(c).getPropertyValue('--tint')
  const from=Math.max(left,x(start)-dx/2),to=Math.min(right,x(end)+dx/2)
  ctx.fillRect(from,0,Math.max(2,to-from),bottom)
  ctx.font='12px sans-serif';ctx.fillStyle=muted;ctx.fillText(axis?.unit||'sample',9,h-6)
  const ticks=Math.min(span-1,Math.max(1,Math.floor((right-left)/86)))
  for(let i=0;i<=ticks;i++){
   const k=lo+Math.round((span-1)*i/(ticks||1))
   ctx.fillStyle=theme[3];ctx.fillRect(x(k),0,1,bottom)
   ctx.fillStyle=muted;ctx.textAlign=!ticks?'center':!i?'left':i===ticks?'right':'center'
   ctx.fillText(coord(k),x(k),h-6)
  }
  ctx.textAlign='left'
  rows.forEach((data,i)=>{
   const signed=i===0||agcMode&&i===1
   const y=pitch*(i+(signed ? .5 : .9)),color=[ink,accent,gold][i]
   let peak=0
   for(let k=lo;k<=hi;k++)if(Number.isFinite(data[k]))peak=Math.max(peak,Math.abs(data[k]))
   ctx.fillStyle=theme[3];ctx.fillRect(left,y,right-left,1)
   ctx.fillStyle=color;ctx.fillText(labels[i],9,pitch*(i+.5)-2)
   ctx.fillStyle=muted;ctx.fillText((signed?'±':'0–')+(+peak.toPrecision(4)),9,pitch*(i+.5)+13,left-14)
   ctx.strokeStyle=color;ctx.lineWidth=i?1.5:1.1;ctx.beginPath()
   let next=false
   for(let k=lo;k<=hi;k++){
    if(!Number.isFinite(data[k])){next=false;continue}
    const py=y-(signed ? .4 : .8)*pitch*data[k]/(peak||1)
    ctx[next?'lineTo':'moveTo'](x(k),py)
    if(!next&&(k===hi||!Number.isFinite(data[k+1])))ctx.lineTo(x(k)+1,py)
    next=true
   }
   ctx.stroke()
  })
  ctx.fillStyle=ink;ctx.fillRect(x(z),0,1,bottom)
  return dx
}
// Preview original samples only. Keep the preview cursor local to the editor.
function previewGain(){
 const c=$('gainPlot'),field=$('gainSample'),zoom=$('gainZoom'),caption=$('gainCaption')
 c.resize?.disconnect()
 c.onclick=c.onkeydown=field.oninput=zoom.onchange=null
 if($('agcTools').hidden)return
 const j=volume&&tab===0?at(B,A):trace,n=D.n
 const selected=num('attr'),agcMode=selected===16,attr=kernelFor(selected)
 const radius=$('windowRadius').valueAsNumber,gainLimit=agcMode?$('gainLimit').valueAsNumber:0
 const minValid=attr===7?gateCoverage():0
 const invalid=message=>{c.hidden=true;caption.textContent=message}
 if(!(j>=0&&j<D.count)||n>262144)return invalid('Preview requires a loaded trace up to 262,144 samples.')
 if(!gateSpec()||minValid===null||!(gainLimit===0||gainLimit>=1))return invalid('Check radius, coverage and limit.')
 const raw=D.values.subarray(j*n,(j+1)*n)
 const gainQC=agcMode?{curve:new Float64Array(n).fill(NaN),limitedSamples:0,limitedTraces:0,zeroRmsSamples:0}:null
 const result=windowAttribute(raw,n,{attr,radius,agcMode,gainLimit,minValid,gainQC})
 const name=agcMode?'AGC':['RMS','Mean |A|','Energy','Std. dev.'][attr-7]
 const rows=[raw,result],labels=['Input',name]
 if(agcMode){rows.push(gainQC.curve);labels.push('Gain ×')}
 const axis=gateAxis(),coord=k=>axis?+((D.depthOrigin??originTime)+k*axis.step).toPrecision(9):k
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(6)):'—'
 const left=96
 let lo=0,hi=n-1,dx=1
 function draw(){
  const z=field.valueAsNumber
  if(!Number.isInteger(z)||z<0||z>=n)return invalid('Enter a sample from 0 to '+(n-1)+'.')
  c.hidden=false
  c.dataset.center=z
  const span=Math.min(n,+zoom.value||n)
  if(hi-lo+1!==span||z<lo||z>hi)lo=Math.max(0,Math.min(n-span,z-Math.floor(span/2)))
  hi=lo+span-1
  const start=Math.max(0,z-radius),end=Math.min(n-1,z+radius)
  let valid=0
  for(let k=start;k<=end;k++)if(Number.isFinite(raw[k]))valid++
  const length=end-start+1
  const status=!Number.isFinite(raw[z])?'Missing center':valid*100<length*minValid?'Low coverage':
   !Number.isFinite(result[z])?'Outside float range':fmt(result[z])
  let text='Trace '+sourceId(j)+' · Sample '+z+(axis?' ('+coord(z)+' '+axis.unit+')':'')+
   ' · Gate '+start+'–'+end+' · '+valid+'/'+length+' valid · '+name+' '+status
  if(agcMode){
   const gain=gainQC.curve[z]
   text+='\nTrace RMS '+fmt(gainQC.reference)+' · Gain '+(Number.isFinite(gain)?fmt(gain)+'×':
    Number.isFinite(result[z])?'undefined (zero RMS)':'—')+' · '+gainQC.limitedSamples+' limited on trace'
  }else if(selected===7&&num('computeMode')===1)text+=' · CPU preview'
  caption.textContent=text+(start<lo||end>hi?' · Gate extends beyond plot':'')
  dx=drawGateTraces(c,rows,labels,agcMode,axis,coord,lo,hi,start,end,z)
 }
 function move(z){field.value=Math.max(0,Math.min(n-1,z));draw()}
 c.onclick=e=>move(lo+Math.max(0,Math.min(hi-lo,Math.round((e.offsetX-left)/dx))))
 c.onkeydown=e=>{
  const z=field.valueAsNumber,k={ArrowRight:z+1,ArrowLeft:z-1,Home:0,End:n-1}[e.key]
  if(Number.isInteger(k)){e.preventDefault();e.stopPropagation();move(k)}
 }
 field.oninput=zoom.onchange=draw
 c.resize=new ResizeObserver(()=>{
  if(c.clientWidth&&c.width!==Math.round(c.clientWidth*(devicePixelRatio||1)))draw()
 })
 c.resize.observe(c);draw()
}
function bindMethodBrowser(){
 const search=$('methodSearch'),list=$('methodList'),editor=$('methodEditor')
 const buttons=Array.from(list.querySelectorAll('button'))
 const aliases={0:'bandpass notch low high taper phase rotation dc gain',1:'differentiate',2:'integrate',
  3:'quadrature',4:'instantaneous amplitude',7:'root mean square',8:'mean absolute',10:'std deviation',
  12:'spectrum frequency',13:'spectrum frequency',16:'automatic gain control',18:'volume',19:'line'}
 const visible=()=>buttons.filter(b=>!b.hidden)
 function filter(){
  const terms=search.value.trim().toLowerCase().split(/\s+/)
  for(const b of buttons){
   const id=b.dataset.method
   const words=[b.textContent,attributeNames[id],aliases[id],b.parentNode.firstElementChild.textContent].join(' ').toLowerCase()
   b.hidden=!terms.every(t=>words.includes(t))
  }
  for(const group of list.children)group.hidden=!group.querySelector('button:not([hidden])')
  const hits=visible(),active=hits.find(b=>b.getAttribute('aria-pressed')==='true')
  for(const b of buttons)b.tabIndex=b===(active||hits[0])?0:-1
  $('methodCount').textContent=hits.length?hits.length+' of '+buttons.length+' methods':'No matching methods'
  list.scrollTop=0
  if(!search.value&&active)active.scrollIntoView({block:'nearest'})
 }
 search.oninput=filter
 function selectMethod(b){
  $('attr').value=b.dataset.method
  warn('');attributeControls()
  editor.scrollTop=0
  for(const item of buttons)item.tabIndex=item===b?0:-1
 }
 list.onclick=e=>{if(e.target.matches('button'))selectMethod(e.target)}
 $('attr').onchange=()=>{
  search.value='';warn('');attributeControls();filter();editor.scrollTop=0
 }
 $('analysisDesk').closest('.windowBody').onkeydown=e=>{
  if(e.isComposing)return
  if(e.ctrlKey&&e.key.toLowerCase()==='f'&&search.offsetWidth){
   e.preventDefault();search.focus();search.select();return
  }
  if(e.target!==search&&!list.contains(e.target))return
  if(e.key==='Escape'&&search.value){
   e.preventDefault();e.stopPropagation();search.value='';filter();search.focus();return
  }
  const hits=visible(),i=hits.indexOf(e.target)
  if(e.key==='Enter'&&i<0){
   e.preventDefault()
   if(hits.length){selectMethod(hits[0]);$('attr').focus()}
   return
  }
  const target=e.key==='ArrowDown'?Math.min(i+1,hits.length-1):
   e.key==='ArrowUp'?(i<0?hits.length-1:Math.max(0,i-1)):
   i>=0&&e.key==='Home'?0:i>=0&&e.key==='End'?hits.length-1:null
  if(target!==null&&hits[target]){
   e.preventDefault()
   for(const b of buttons)b.tabIndex=b===hits[target]?0:-1
   hits[target].focus()
  }
 }
 filter()
}
function presetFields(id){
 const kind=kernelFor(id),fields=id===13?[]:['percent']
 if(kind<7)return fields.concat('low','high','notch','band','taper','agc','tg','phase','dc','rms',[5,6].includes(id)?['phaseFloor']:[])
 if(kind>=14)return fields.concat('slopeRadius','slopeLag')
 if(kind>=12)return fields.concat('spectralRadius','spectralBin','spectralTarget')
 fields.push('windowRadius')
 if(kind===7)fields.push('rmsCoverage',id===16?'gainLimit':'computeMode')
 if(kind===11){
  fields.push('minComplete')
  if(!lineAttribute(id))fields.push('minBins')
 }
 return fields
}
function bindProcessingPresets(){
 const key='seis3d.processing.v1',list=$('presetList'),name=$('presetName'),status=$('presetStatus')
 const axis=gateAxis()||{step:1,unit:'sample'}
 const margins=id=>[11,14,18].includes(id)&&$('useMargins')?$('useMargins').checked:null
 const valid=p=>p&&typeof p.name==='string'&&p.name.trim()&&p.name.length<=48&&
  Number.isInteger(p.id)&&p.id>=0&&p.id<attributeNames.length&&
  ['ms','m','sample'].includes(p.unit)&&Number.isFinite(p.step)&&p.step>0&&
  [true,false,null].includes(p.margin)&&typeof p.hz==='boolean'&&Array.isArray(p.values)&&
  p.values.length===presetFields(p.id).length&&p.values.every((v,i)=>
   ['dc','rms'].includes(presetFields(p.id)[i])?typeof v==='boolean':Number.isFinite(v))
 let raw,items
 try{
  raw=localStorage.getItem(key)
  items=raw===null?[]:JSON.parse(raw)
  // Presets from before 4.46 have no relative envelope floor.
  if(Array.isArray(items))for(const p of items){
   if([5,6].includes(p?.id)&&Array.isArray(p.values)&&p.values.length===presetFields(p.id).length-1)p.values.push(1)
  }
  if(!Array.isArray(items)||items.length>32||!items.every(valid))throw Error()
 }catch{
  $('presetControls').disabled=true
  status.textContent='Local presets unavailable. Check storage access or saved data.'
  return
 }
 function render(index){
  $('exportPresets').disabled=!items.length
  list.replaceChildren(new Option('Choose a local preset',''))
  items.forEach((p,i)=>list.add(new Option(p.name+' · '+attributeNames[p.id],i)))
  list.value=index
  list.onchange()
 }
 function describe(p){
  const fields=presetFields(p.id),parts=[attributeNames[p.id],p.step+' '+p.unit+' spacing']
  const value=k=>p.values[fields.indexOf(k)]
  if(fields.includes('windowRadius'))parts.push((2*value('windowRadius')+1)+' samples')
  if([5,6].includes(p.id))parts.push('Floor '+value('phaseFloor')+'%')
  if(p.id===16)parts.push(value('gainLimit')?'Limit '+value('gainLimit')+'×':'Unlimited gain')
  if(fields.includes('minBins'))parts.push('≥'+value('minBins')+' bins')
  if(fields.includes('spectralTarget'))parts.push(value('spectralTarget')+' Hz')
  if(fields.includes('slopeLag'))parts.push('±'+value('slopeLag')+' samples/bin')
  if(fields.includes('low'))parts.push('Low '+value('low')+' Hz','High '+value('high')+' Hz')
  return parts.join(' · ')
 }
 list.onchange=()=>{
  const p=items[list.value]
  $('loadPreset').disabled=$('deletePreset').disabled=!p
  $('deletePreset').textContent='Delete'
  status.textContent=p?describe(p):'This browser only · Up to 32 presets'
 }
 function storeItems(next,index,message){
  try{
   if(localStorage.getItem(key)!==raw)return warn('Presets changed in another window. Reopen processing.')
   const json=JSON.stringify(next)
   localStorage.setItem(key,json);raw=json;items=next
  }catch{return warn('Cannot write local presets. Check browser storage.')}
  render(index);status.textContent=message;warn('');return true
 }
 $('savePreset').onclick=()=>{
  const id=num('attr'),title=name.value.trim()
  if(!title||items.some(p=>p.name.toLowerCase()===title.toLowerCase()))return warn('Enter a unique preset name.')
  if(items.length>=32)return warn('Delete a preset before saving another.')
  if(id<7&&num('dtp')!==(axis.unit==='ms'?axis.step:0))return warn('Use the survey sampling interval before saving a filter preset.')
  if(!processingPlan(true))return
  const values=presetFields(id).map(k=>$(k).type==='checkbox'?$(k).checked:$(k).value===''?null:num(k))
  const p={name:title,id,unit:axis.unit,step:axis.step,margin:margins(id),hz:$('spectralTarget').dataset.mode==='hz',values}
  if(!valid(p))return warn('Complete all numeric settings before saving.')
  storeItems([...items,p],items.length,'Saved locally · '+title)
 }
 $('deletePreset').onclick=()=>{
  if($('deletePreset').textContent==='Delete'){$('deletePreset').textContent='Confirm delete';return}
  storeItems(items.filter((_,i)=>i!==num('presetList')),'','Preset deleted')
 }
 $('loadPreset').onclick=()=>{
  list.onchange()
  const p=items[list.value]
  if(!p)return
  if(timingIssue||D.variable||axis.step!==p.step||axis.unit!==p.unit)return warn('Sampling mismatch. This preset requires '+p.step+' '+p.unit+' spacing.')
  if((p.margin===null)!==(margins(p.id)===null)||p.margin&&$('useMargins').disabled)return warn('This preset needs a matching inline group and margin availability.')
  const keys=presetFields(p.id)
  if(p.id<7)keys.push('dtp')
  const before=keys.map(k=>[$(k),$(k).value,$(k).checked])
  const old=num('attr'),mode=$('spectralTarget').dataset.mode
  $('attr').value=p.id
  keys.forEach((k,i)=>{
   if(k==='dtp')$(k).value=axis.unit==='ms'?axis.step:''
   else if($(k).type==='checkbox')$(k).checked=p.values[i]
   else $(k).value=p.values[i]
  })
  const prior=margins(p.id)
  if(prior!==null)$('useMargins').checked=p.margin
  if([12,13].includes(p.id))$('spectralTarget').dataset.mode=p.hz?'hz':'bin'
  if(!processingPlan(true)){
   const msg=$('warning').textContent
   before.forEach(([el,v,c])=>{el.value=v;el.checked=c})
   if(prior!==null)$('useMargins').checked=prior
   $('spectralTarget').dataset.mode=mode||'bin'
   $('attr').value=old;attributeControls();warn(msg)
   return
  }
  $('lineOrdered').checked=false
  $('attr').onchange();editGate()
  status.textContent='Loaded · '+describe(p)+' · Review before Apply'
 }
 const schema='seis3d.presets.v1',file=$('presetFile'),review=$('presetReview')
 function portable({id,name,unit,step,margin,hz,values}){
  const settings=Object.fromEntries(presetFields(id).map((field,i)=>[field,values[i]]))
  return {name,method:attributeNames[id],unit,step,margin,hz,settings}
 }
 function decode(data){
  const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
   Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
  if(!exact(data,['schema','presets'])||data.schema!==schema||!Array.isArray(data.presets)||
   !data.presets.length||data.presets.length>32)throw Error()
  const seen=new Set()
  return data.presets.map(entry=>{
   if(!exact(entry,['name','method','unit','step','margin','hz','settings']))throw Error()
   const {name,method,unit,step,margin,hz,settings:s}=entry,id=attributeNames.indexOf(method)
   if([5,6].includes(id)&&exact(s,presetFields(id).slice(0,-1)))s.phaseFloor=1
   if(id<0||!exact(s,presetFields(id)))throw Error()
   const p={name,id,unit,step,margin,hz,values:presetFields(id).map(k=>s[k])}
   const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max
   if(!valid(p)||name!==name.trim()||/[\u0000-\u001f\u007f]/.test(name)||seen.has(name.toLowerCase())||
    unit==='sample'&&step!==1||margin!==null&&![11,14,18].includes(id)||
    'phaseFloor' in s&&(s.phaseFloor<0||s.phaseFloor>99)||
    'percent' in s&&!(s.percent>0&&s.percent<=100)||
    'windowRadius' in s&&!integer(s.windowRadius,0,2000000)||
    'minBins' in s&&!integer(s.minBins,2,9)||
    'minComplete' in s&&!integer(s.minComplete,0,100)||
    'rmsCoverage' in s&&!integer(s.rmsCoverage,0,100)||
    'computeMode' in s&&!integer(s.computeMode,0,1)||
    'gainLimit' in s&&s.gainLimit!==0&&s.gainLimit<1||
    'slopeRadius' in s&&(!integer(s.slopeRadius,3,64)||!integer(s.slopeLag,2,12))||
    'spectralRadius' in s&&(unit!=='ms'||!integer(s.spectralRadius,2,512)||
      !integer(s.spectralBin,1,s.spectralRadius-1)||s.spectralTarget<=0)||
    id<7&&(Math.min(s.low,s.high,s.notch,s.taper,s.agc)<0||s.band<=0||Math.abs(s.tg)>6))throw Error()
   seen.add(name.toLowerCase())
   return p
  })
 }
 $('exportPresets').onclick=()=>{
  const data={schema,presets:items.map(portable)}
  try{decode(data)}catch{return warn('Check local preset names and values before exporting.')}
  download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'Seis3D-presets.json')
 }
 let request=0
 function cancelReview(){
  request++
  review.hidden=true;status.hidden=false
  $('presetRows').replaceChildren();$('presetRows').onchange=null
  $('mergePresets').onclick=null
  $('presetControls').disabled=false
 }
 $('cancelPresets').onclick=cancelReview
 $('importPresets').onclick=()=>file.click()
 file.onchange=async()=>{
  const source=file.files[0]
  file.value=''
  if(!source)return
  warn('')
  if(source.size>65536)return warn('Preset files must be at most 64 KiB.')
  const token=++request
  let incoming
  try{incoming=decode(JSON.parse(await source.text()))}
  catch{if(token===request&&file.isConnected)warn('Invalid Seis3D preset backup. Nothing imported.');return}
  if(!file.isConnected||token!==request||!lab.open)return
  $('presetControls').disabled=true
  review.hidden=false;status.hidden=true
  const checks=incoming.map(p=>{
   const conflict=items.some(q=>q.name.toLowerCase()===p.name.toLowerCase())
   const row=document.createElement('label'),box=document.createElement('input')
   box.type='checkbox';box.disabled=conflict;box.checked=!conflict
   const title=document.createElement('strong'),info=document.createElement('span')
   title.textContent=p.name
   info.textContent=describe(p)
   if(conflict)info.textContent='Keep existing · '+info.textContent
   else if(p.unit!==axis.unit||p.step!==axis.step)info.textContent+=' · Different sampling'
   row.append(box,title,info)
   $('presetRows').append(row)
   return box
  })
  const selected=()=>incoming.filter((_,i)=>checks[i].checked&&!checks[i].disabled)
  function count(){
   const n=selected().length,space=32-items.length
   const conflicts=checks.filter(c=>c.disabled).length
   $('mergeCount').textContent=n+' selected · '+space+' free · '+conflicts+' name conflict'+(conflicts===1?'':'s')+
    (n>space?' · Deselect '+(n-space)+' to continue':'')
   $('mergePresets').disabled=!n||n>space
  }
  $('presetRows').onchange=count
  $('mergePresets').onclick=()=>{
   const add=selected()
   if(!add.length||items.length+add.length>32)return
   if(storeItems(items.concat(add),items.length,'Imported '+add.length+' · Select Load to review settings'))cancelReview()
  }
  count()
  $('presetRows').scrollTop=0
  $('cancelPresets').focus()
 }
 render('')
}
const methodGroups=[['Conditioning',0,16],['Window statistics',7,8,9,10],['Trace',1,2,3,4,5,6],['Spectral',12,13],['Line',17,19],['Volume',11,18,14,15]]
const methodLabels={0:'Trace filters',12:'Spectral amplitude',13:'Spectral phase',14:'Inline slope',15:'Crossline slope'}
function processPanel(attributes=false,preferred=null){
 if(D.preview)return warn('Wait for the survey to finish loading.')
 const methods=methodGroups,labels=methodLabels,spectral=spectralDefaults(D)
 const margins=inlineMargins(D)
 panel(attributes?'Generate attributes':'Trace processing',`
 <div class=scopeLine><strong>${D.count.toLocaleString('en-US')} traces</strong> Original samples · Entire loaded window<span hidden id=batchPlan></span></div>
 <div id=analysisDesk><div id=methodBrowser>
 <label><input id=methodSearch type=search placeholder="Find method   Ctrl+F" aria-label="Find processing method" aria-keyshortcuts="Control+f" aria-controls=methodList autocomplete=off></label>
 <span id=methodCount role=status></span><nav id=methodList aria-label="Processing methods">
 ${methods.map(([title,...ids])=>'<div><h3>'+title+'</h3>'+ids.map(id=>'<button type=button data-method="'+id+'">'+(labels[id]||attributeNames[id])+'</button>').join('')+'</div>').join('')}
 </nav></div><div class=methodEditor id=methodEditor>
 <label class=singleField>Output ${choice('attr',attributeNames,preferred??(attributes?7:0))}</label>
 <details id=processingPresets><summary>Local presets</summary>
 <fieldset id=presetControls><select id=presetList aria-label="Saved processing presets"></select>
 <button id=loadPreset>Load</button><button id=deletePreset>Delete</button>
 <input id=presetName maxlength=48 placeholder="New preset name" aria-label="New preset name" autocomplete=off>
 <button id=savePreset>Save as new</button>
 <div id=presetTransfer><button id=exportPresets>Back up all</button><button id=importPresets>Import JSON…</button>
 <input type=file id=presetFile hidden accept=".json,application/json"></div></fieldset>
 <div id=presetReview hidden><h3>Review incoming presets</h3>
 <div id=presetRows></div><small id=mergeCount role=status></small>
 <div class=row><button id=cancelPresets>Cancel import</button><button class=primary id=mergePresets>Import selected</button></div></div>
 <small role=status id=presetStatus></small></details>
 <div id=agcTools hidden>
 <div id=gainHead><strong>Trace preview · Independent scales</strong>
 <label>View <select id=gainZoom><option value=0>Full trace</option><option value=129>129 samples</option><option value=65>65 samples</option></select></label>
 <label>Sample <input id=gainSample type=number min=0 max=${D.n-1} step=1 value=${Math.max(0,Math.min(D.n-1,Z||0))}></label></div>
 <canvas id=gainPlot tabindex=0 title="Click or use arrow keys to inspect a gate" aria-describedby=gainCaption aria-label="Original trace and window attribute. Use left and right arrows to inspect samples."></canvas>
 <output id=gainCaption aria-live=polite></output></div>
 <label id=confirmLine hidden><input id=lineOrdered type=checkbox> I verified one ordered poststack line with uniform trace spacing.</label>
 <div id=volumePreview hidden>
 <div id=volumeHead><strong>3 × 3 traces · Shared scale</strong><span id=volumeExtent></span><label>Sample <input id=volumeSample type=number min=0 max=${D.n-1} step=1 value=${Math.max(0,Math.min(D.n-1,Z||0))}></label></div>
 <div id=volumeWaves></div><output id=volumeCaption aria-live=polite></output></div>
 <div id=linePreview hidden>
 <div id=lineHead><strong id=lineTitle></strong><label>Sample <input id=lineSample type=number min=0 max=${D.n-1} step=1 value=${Math.max(0,Math.min(D.n-1,Z||0))}></label></div>
 <canvas id=linePlot tabindex=0 aria-label="Three original traces and attribute. Click or use arrow keys to inspect a sample." aria-describedby=lineCaption></canvas>
 <output id=lineCaption aria-live=polite></output></div>
 <div id=windowTools><h3>Analysis window</h3>
 <div class=fields>
 <label class=parameter id=spanField ${gateAxis()?'':'hidden'} title="First to last sample center. Nearest centered gate, ties upward.">Span (${gateAxis()?.unit||'samples'})<input id=gateSpan type=number step=any min=0></label>
 ${input('windowRadius','Radius (samples)',Math.min(8,D.n-1),1)}<label class=parameter id=binField hidden>Minimum bins (2–9)<input id=minBins type=number min=2 max=9 step=1 value=2></label><label class=parameter id=completeField hidden>Minimum complete (%)<input id=minComplete type=number value=0 min=0 max=100 step=1></label><label class=parameter id=coverageField>Minimum valid (%)<input type=number id=rmsCoverage value=0 min=0 max=100 step=1></label>
 <label class=parameter id=limitField hidden>Gain limit (×)<input id=gainLimit type=number min=0 step=any value=12></label>
 <label class=parameter id=rmsChoice hidden>Compute engine ${choice('computeMode',['CPU · Reference','WebGPU'])}</label>
 </div><output id=gateSize></output><div id=gpuPlan hidden></div><p id=attributeHelp></p></div>
 ${margins?`<div id=marginField hidden><label><input type=checkbox id=useMargins ${margins.bytes<=16777216?'checked':'disabled'}> Include adjacent source inlines</label>
 <p>${margins.bytes<=16777216?margins.rows.length+(margins.rows.length===1?' extra inline':' extra inlines')+' for calculation only. Output stays within this group.':'Adjacent samples exceed the 16 MiB limit. Only this group will be used.'}</p></div>`:''}
 <p id=coverageNote role=status hidden></p><div id=rmsEngine hidden>
 <small>Experimental WebGPU checks up to 17 gates per tile. Radius ≤64, trace length ≤262,144 samples. The CPU restarts from trace one if needed. Software adapters may be slower.</small>
 ${D.source&&isWindow()&&!D.variable&&D.n<=262144?'<div class=row><button id=rmsFile onclick="rmsFilePanel()">Export original file RMS…</button><small>CPU · All traces</small></div>':''}</div>
 <div id=slopeTools hidden>
 <div id=slopeHead><strong>Trace alignment</strong>
 <label>Sample <input id=slopeSample type=number min=0 max=${D.n-1} step=1 value=${Z||0}></label>
 <button type=button id=slopeReset>At cursor</button></div>
 <div class=fields>${input('slopeRadius','Window radius (samples)',8,1)}${input('slopeLag','Search ± (samples/bin)',Math.max(2,Math.min(4,maxSlopeLag())),1)}</div>
 <strong id=slopeBudget hidden>Over processing limit. Reduce the search or load a smaller region.</strong>
 <canvas id=slopePlot tabindex=0 aria-label="Trial lag in samples per bin. Click or use arrows to align traces. Enter returns to the peak." aria-describedby=slopeCaption></canvas>
 <output id=slopeCaption aria-live=polite></output>
 <small>Click a lag or use ← → to align the original traces. Enter returns to the peak. Apply always fits the best valid peak.</small>
 <p id=slopeAxis></p>
 <small>Use a regular poststack grid. Both neighbors must correlate at 0.65 or better. Gaps, ambiguous peaks and peaks at the search limit stay blank. Output is in samples per bin, independent of line numbering.</small></div>
 <div id=spectralTools hidden>
 <div id=spectralHead><strong>Original trace · <span>Hann weight</span></strong>
 <label>Sample <input id=spectralSample type=number min=0 max=${D.n-1} step=1 value=${Math.max(0,Math.min(D.n-1,Z||0))}></label>
 <button id=spectralReset type=button title="Return to survey sample">At cursor</button></div>
 <canvas id=spectralGate tabindex=0 aria-label="Original trace with Hann taper. Click or use arrow keys to move the gate." aria-describedby=spectralReadout></canvas>
 <div class=filterKey><strong>Relative spectrum</strong><span id=requestKey>Target</span><span>Applied bin</span></div>
 <canvas id=localSpectrum tabindex=0 aria-label="Select a frequency bin by clicking or using arrow keys" aria-describedby=spectralReadout></canvas>
 <output id=spectralReadout aria-live=polite></output>
 <div id=spectralFields class=fields><label>Target (Hz)<input id=spectralTarget type=number step=any min=0></label>
 ${input('spectralRadius','Radius (samples)',spectral.radius,1)} ${input('spectralBin','Bin',spectral.bin,1)}</div>
 <strong id=spectralInfo aria-live=polite></strong>
 <small>Targets snap to the nearest bin. A shorter window increases bin spacing. Nearby frequencies can leak into the selected bin.</small>
 <p id=spectralHelp></p></div>
 <div id=filterTools>
 <div id=analyticTools hidden>
 <div id=analyticHead><strong id=analyticTitle></strong><select id=analyticSpan aria-label="Trace preview span"><option value=0>Full trace</option><option value=128>128 samples</option><option value=64>64 samples</option></select><div id=floorField>${input('phaseFloor','Envelope floor (%)',1)}</div></div>
 <canvas id=analyticPlot tabindex=0 aria-label="Analytic trace. Click or use arrow keys to select a sample." aria-describedby=analyticReadout></canvas>
 <output id=analyticReadout aria-live=polite></output>
 <small id=analyticNote></small></div>
 <div id=filterCompare><div class=filterKey><strong>Amplitude spectrum</strong><span>Input</span><span>Output</span></div>
 <div id=filterGraph><canvas id=filterPlot width=1200 height=250 tabindex=0 aria-label="Amplitude relative to the larger spectral peak. Click or use arrow keys to inspect FFT bins." aria-describedby=filterReadout></canvas><i id=filterMarker aria-hidden=true></i></div>
 <output id=filterReadout aria-live=polite></output></div>
 <small id=filterStatus role=status></small>
 <h3>Frequency filter · Hz</h3><div class=fields>
 ${input('low','Low cut',0)}${input('high','High cut',0)}
 ${input('taper','Transition',0)}${input('dtp','Interval (ms)',D.depthStep?'':D.dt?traceStep(0):'')}
 ${input('notch','Notch center',0)}${input('band','Notch width',4)}</div>
 <small>Zero disables a cutoff or notch. Cosine transitions extend outside the passband. Shading marks stop bands. Both curves share a peak reference.</small>
 <h3>Sampling and gain</h3>
 <div class=fields>${input('agc','AGC (ms)',0)}${input('tg','Gain (1+t)ⁿ',0)}${input('phase','Phase (°)',0)}
 <label><input type=checkbox id=dc> Remove DC</label><label><input type=checkbox id=rms> Normalize RMS</label></div>
 <small>AGC takes precedence over full-trace RMS normalization.</small>
 </div>
 <div id=aperture hidden></div>
 <div id=clipTools><h3>Display</h3><div class=fields>${input('percent','Clip percentile',99)}<div class=row><button onclick="clip=percentClip(processed||D.values,num('percent'));paint();closeLab()">Set clip only</button></div></div></div>
 <p>Press B to compare with the original. Export uses the active result.</p></div></div>
 <div class=actions><button onclick="clearProcess()">Restore original</button><button class=push onclick="toggleProcess()">Compare A / B</button><button class=primary onclick="applyProcess()">Apply</button></div>`)
 $('filterTools').oninput=()=>{warn('');previewFilter()}
 $('slopeTools').oninput=()=>{warn('');previewSlope()}
 $('slopeReset').onclick=()=>{$('slopeSample').value=Z;previewSlope()}
 new ResizeObserver(([{target:c}])=>{
  if(c.clientWidth>=160&&c.width!==Math.round(c.clientWidth*(devicePixelRatio||1)))previewSlope()
 }).observe($('slopePlot'))
 $('spectralTools').oninput=spectralSettings
 $('spectralReset').onclick=()=>{$('spectralSample').value=Z;spectralSettings()}
 const resize=new ResizeObserver(entries=>{
  if(entries.some(({target:c})=>c.clientWidth>=120&&c.width!==Math.round(c.clientWidth*(devicePixelRatio||1))))spectralSettings()
 })
 resize.observe($('localSpectrum'));resize.observe($('spectralGate'))
 $('lineOrdered').onchange=()=>{previewLine();if(!D.gatherOnly&&$('warning').textContent===lineOrderError)warn('')}
 $('computeMode').onchange=attributeControls
 $('minComplete').oninput=$('rmsCoverage').oninput=describeCoverage
 $('windowRadius').oninput=()=>editGate()
 $('gateSpan').oninput=()=>editGate(true)
 editGate()
 $('minBins').oninput=()=>{if($('warning').textContent===binError&&$('minBins').validity.valid)warn('')}
 $('volumeSample').oninput=previewVolume
 $('windowTools').oninput=()=>{previewGain();previewLine();previewVolume()}
 if($('useMargins'))$('useMargins').onchange=()=>{showAperture(num('attr'));previewVolume();previewSlope()}
 attributeControls();bindMethodBrowser();bindProcessingPresets()
}
function percentClip(arr,p){
 let s=[],step=Math.ceil(arr.length/150000)
 for(let i=0;i<arr.length;i+=step){
  const j=i+(Math.imul(i/step+1,2654435761)>>>0)%Math.min(step,arr.length-i)
  if(Number.isFinite(arr[j]))s.push(Math.abs(arr[j]))
 }
 s.sort((a,b)=>a-b);return s[Math.floor((s.length-1)*Math.min(100,Math.max(0,p))/100)]||s.at(-1)||1
}
function traceOptions(dt){
 return {...([5,6].includes(num('attr'))?{phaseFloor:$('phaseFloor').valueAsNumber}:{}),
  agc:num('agc')?Math.max(1,Math.round(num('agc')/(2*dt))):0,
  dc:$('dc').checked,rms:$('rms').checked,timeGain:num('tg'),low:num('low'),high:num('high'),
  notch:num('notch'),band:num('band'),taper:num('taper'),phase:num('phase'),attr:num('attr')}
}
function filterError(dt,opt){
 const {low,high,notch,band,taper}=opt
 if(D.variable||timingIssue)return 'Requires uniform trace lengths and timing'
 if([5,6].includes(opt.attr)){
  if(!(opt.phaseFloor>=0&&opt.phaseFloor<=99))return 'Use an envelope floor between 0 and 99%.'
  if(opt.rms||opt.agc||opt.timeGain)return 'Turn off RMS normalization, AGC and time gain to retain degrees or Hz.'
  if(opt.attr===6&&D.dt&&dt!==traceStep(0))return 'Use the survey interval of '+traceStep(0)+' ms for instantaneous frequency.'
 }
 const timed=low||high||notch||opt.agc||opt.timeGain||[1,2,6].includes(opt.attr)
 if(timed&&D.depthStep)return 'Time processing is unavailable for depth data'
 if(timed&&!$('dtp').value)return 'Enter the actual sampling interval in ms for time processing.'
 if(!(dt>0)||!Number.isFinite(500/dt))return 'Use a positive sampling interval.'
 const limit=500/dt
 const bin=1000/(dt*2**Math.ceil(Math.log2(D.n)))
 if([low,high,notch].some(v=>v<0||v>limit))return 'Use frequencies between 0 and Nyquist ('+(+limit.toFixed(5))+' Hz).'
 if(high&&low>=high)return 'Low cut must be below high cut.'
 if(band<=0||notch&&(notch-band/2<0||notch+band/2>limit))return 'Use a positive notch width within 0 Hz and Nyquist.'
 if(notch&&Math.abs(notch-Math.round(notch/bin)*bin)>=band/2)
  return 'Notch misses every FFT bin. Increase the width or change its center.'
 if(taper<0||taper&&(!low&&!high||low&&low<taper||high&&high+taper>limit))
  return 'Set a cutoff and keep the transition inside 0 Hz and Nyquist.'
 if((low||high||notch)&&!taper){
  const first=Math.ceil(low/bin),last=Math.floor((high||limit)/bin)
  if(first>last||notch&&Math.max(Math.abs(first*bin-notch),Math.abs(last*bin-notch))<band/2)
   return 'No FFT bins remain. Widen the passband or reduce the notch.'
 }
 if(num('agc')<0||Math.abs(opt.timeGain)>6)return 'Use a nonnegative AGC window and a gain exponent within ±6.'
 return ''
}
function previewAnalytic(dt,opt,error){
 const n=D.n,j=volume&&tab===0?at(B,A):trace
 const chart=$('analyticPlot'),readout=$('analyticReadout'),note=$('analyticNote')
 const timed=!D.depthStep&&!!$('dtp').value
 $('analyticTitle').textContent='Analytic signal · Trace '+(j>=0&&j<D.count?sourceId(j):'—')
 chart.hidden=true
 chart.onclick=chart.onkeydown=null
 $('analyticSpan').oninput=null
 chart.observer?.disconnect()
 readout.textContent=''
 note.textContent=''
 if(error)return
 if(j<0||j>=D.count||n<2||n>65536){
  note.textContent='Preview requires a loaded trace with 2–65,536 samples.'
  return
 }
 const data={}
 for(const key of ['real','quad','envelope','phase','frequency'])data[key]=new Float32Array(n).fill(NaN)
 analyticVolume(D.values.subarray(j*n,(j+1)*n),n,dt,opt,data)
 chart.hidden=false
 const floor=opt.phaseFloor??1
 note.textContent='Before gain · Phase requires envelope > '+floor+'% of each continuous run’s peak.'+
  (timed?' Hz requires three valid samples.':'')+' FFT edges can ring.'
 let peak=0
 for(const v of data.envelope)if(v>peak)peak=v
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(5)):'—'
 const accent=theme[6],blue=theme[7]?'#18599e':'#85beff',orange=theme[7]?'#a14100':'#ffb66e'
 const ctx=chart.getContext('2d'),left=92
 let z=Math.max(0,Math.min(n-1,Number(chart.dataset.sample??Z)||0)),lo,hi
 function draw(){
  chart.dataset.sample=z
  const width=chart.clientWidth,height=chart.clientHeight,dpr=devicePixelRatio||1
  chart.width=Math.round(width*dpr);chart.height=Math.round(height*dpr)
  ctx.scale(dpr,dpr)
  const span=Math.min(n,num('analyticSpan')||n)
  lo=Math.max(0,Math.min(n-span,z-Math.floor(span/2)))
  hi=lo+span-1
  const pitch=(height-24)/(timed?3:2),dx=(width-left-14)/(hi-lo)
  const x=k=>left+dx*(k-lo)
  ctx.fillStyle=theme[1];ctx.fillRect(0,0,width,height)
  ctx.font='12px sans-serif'
  function line(x0,y0,x1,y1,color){
   ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke()
  }
  const axis=k=>D.depthStep?fmt((D.depthOrigin??0)+k*D.depthStep):timed?fmt(traceStart(j)+k*dt):String(k)
  const unit=D.depthStep?'m':timed?'ms':'sample'
  ctx.fillStyle=theme[5];ctx.fillText(unit,10,height-6)
  const ticks=Math.max(1,Math.floor((width-left)/86))
  for(let i=0;i<=ticks;i++){
   const k=lo+Math.round(i*(span-1)/ticks)
   ctx.textAlign=i===ticks?'right':i===0?'left':'center'
   ctx.fillText(axis(k),x(k),height-6)
   line(x(k),4,x(k),height-23,theme[3])
  }
  ctx.textAlign='left'
  function row(index,label,limit,color){
   const y=(index+.5)*pitch
   ctx.fillStyle=color;ctx.fillText(label,10,y-3)
   ctx.fillStyle=theme[5];ctx.fillText('±'+fmt(limit),10,y+13)
   line(left,y,x(hi),y,theme[3])
   return (values,ink,sign=1)=>{
    ctx.beginPath();ctx.strokeStyle=ink;ctx.lineWidth=1.25
    let prev=NaN
    for(let k=lo;k<=hi;k++){
     const v=values[k]
     if(Number.isFinite(v)){
      const p=y-sign*.44*pitch*v/(limit||1)
      if(!Number.isFinite(prev)||index===1&&Math.abs(v-prev)>180)ctx.moveTo(x(k),p)
      else ctx.lineTo(x(k),p)
     }
     prev=v
    }
    ctx.stroke()
   }
  }
  const quad=opt.attr===3
  const wave=row(0,quad?'Quadrature':'Real',peak,theme[4])
  wave(quad?data.quad:data.real,theme[4])
  wave(data.envelope,accent);wave(data.envelope,accent,-1)
  row(1,'Phase °',180,blue)(data.phase,blue)
  if(timed)row(2,'Freq. Hz',500/dt,orange)(data.frequency,orange)
  line(x(z),2,x(z),height-22,theme[4])
  readout.textContent='Sample '+z+(unit==='sample'?'':' · '+axis(z)+' '+unit)+'   |   '+(quad?'Quad '+fmt(data.quad[z]):'Real '+fmt(data.real[z]))+
   '   Env '+fmt(data.envelope[z])+'   Phase '+fmt(data.phase[z])+'°'+(timed?'   Freq '+fmt(data.frequency[z])+' Hz':'')
 }
 chart.onclick=e=>{
  z=Math.max(lo,Math.min(hi,lo+Math.round((e.offsetX-left)*(hi-lo)/(chart.clientWidth-left-14))))
  draw()
 }
 chart.onkeydown=e=>{
  const next={ArrowLeft:z-1,ArrowRight:z+1,Home:0,End:n-1}[e.key]
  if(next===undefined)return
  e.preventDefault();e.stopPropagation();z=Math.max(0,Math.min(n-1,next));draw()
 }
 $('analyticSpan').oninput=e=>{e.stopPropagation();draw()}
 chart.observer=new ResizeObserver(()=>{
  if(chart.clientWidth&&chart.width!==Math.round(chart.clientWidth*(devicePixelRatio||1)))draw()
 })
 chart.observer.observe(chart)
 draw()
}
function previewFilter(){
 const panel=$('filterCompare'),status=$('filterStatus'),chart=$('filterPlot')
 const dt=$('dtp').value?num('dtp'):1,opt=traceOptions(dt)
 const error=filterError(dt,opt)
 if(opt.attr>=3&&opt.attr<=6)previewAnalytic(dt,opt,error)
 panel.hidden=opt.attr!==0||D.depthStep||!$('dtp').value
 chart.hidden=true
 $('filterReadout').textContent=''
 $('filterMarker').hidden=true
 chart.onclick=chart.onkeydown=null
 status.textContent=error||(D.depthStep?'Frequency filters require time data.':!$('dtp').value?'Set the sampling interval to preview frequencies.':'')
 if(error||panel.hidden)return
 const n=D.n,j=volume&&tab===0?at(B,A):trace
 if(j<0||j>=D.count||n<2||n>65536){
  status.textContent='Preview requires a loaded trace with 2–65,536 samples.'
  return
 }
 const raw=D.values.subarray(j*n,(j+1)*n)
 const output=transform(raw,n,dt,opt)
 const size=2**Math.ceil(Math.log2(n)),last=size/2,nyquist=500/dt
 let peak=0
 const spectra=[raw,output].map(data=>{
  const r=new Float64Array(size),im=new Float64Array(size)
  for(let i=0;i<n;i++)if(Number.isFinite(data[i]))r[i]=data[i]
  fft(r,im)
  for(let i=0;i<=last;i++){
   r[i]=Math.hypot(r[i],im[i])*(i&&i<last?2:1)
   peak=Math.max(peak,r[i])
  }
  return r
 })
 const fmt=x=>+x.toPrecision(5)
 status.textContent='Trace '+sourceId(j)+' · Nyquist '+fmt(nyquist)+' Hz · Bin '+fmt(nyquist/last)+' Hz'+
  (raw.every(Number.isFinite)?'':' · Gaps zero-filled for FFT')+(peak?'':' · No energy')
 chart.hidden=false
 const g=chart.getContext('2d'),style=getComputedStyle(chart)
 const color=k=>style.getPropertyValue('--'+k)
 g.clearRect(0,0,1200,250)
 // Mark stop bands separately from measured spectra, which can contain leakage.
 const shade=(a,b)=>{
  if(b>a)g.fillRect(84+1040*a/nyquist,22,1040*(b-a)/nyquist,180)
 }
 g.fillStyle=color('tint')
 shade(0,opt.low-opt.taper)
 if(opt.high)shade(opt.high+opt.taper,nyquist)
 if(opt.notch)shade(opt.notch-opt.band/2,opt.notch+opt.band/2)
 g.font='22px sans-serif';g.fillStyle=color('mut');g.textAlign='right'
 for(let k=0;k<=3;k++){
  const y=22+60*k
  g.fillText(k?-20*k:'0 dB',74,y+7)
  g.fillStyle=color('line');g.fillRect(84,y,1040,1);g.fillStyle=color('mut')
 }
 g.textAlign='center'
 for(let k=0;k<=4;k++){
  const x=84+k*260
  g.fillText(fmt(nyquist*k/4)+(k===4?' Hz':''),x,235)
  g.fillStyle=color('line');g.fillRect(x,22,1,180);g.fillStyle=color('mut')
 }
 if(!peak)return
 $('filterMarker').hidden=false
 spectra.forEach((s,i)=>{
  g.beginPath();g.strokeStyle=color(i?'a':'mut');g.lineWidth=i?3:2
  g.setLineDash(i?[]:[8,5])
  for(let k=0;k<=last;k++){
   const y=22-3*Math.max(-60,20*Math.log10(s[k]/peak))
   g.lineTo(84+1040*k/last,y)
  }
  g.stroke()
 })
 // Keep bin interrogation independent of the FFT and the survey cursor.
 const readout=$('filterReadout'),marker=$('filterMarker')
 function inspect(bin){
  const k=Math.max(0,Math.min(last,Math.round(bin)))
  chart.dataset.bin=k
  marker.style.left=(84+1040*k/last)/12+'%'
  const level=x=>x>0?(20*Math.log10(x/peak)).toFixed(2)+' dB':'−∞ dB'
  const frequency=+(k*nyquist/last).toPrecision(8)
  readout.textContent='Bin '+k+' · '+frequency+' Hz · Input '+level(spectra[0][k])+' · Output '+level(spectra[1][k])
 }
 chart.onclick=e=>{
  const r=chart.getBoundingClientRect()
  inspect(((e.clientX-r.left)*chart.width/r.width-84)*last/1040)
 }
 chart.onkeydown=e=>{
  const k=+chart.dataset.bin
  const target={ArrowLeft:k-1,ArrowRight:k+1,Home:0,End:last}[e.key]
  if(Number.isInteger(target)){e.preventDefault();e.stopPropagation();inspect(target)}
 }
 let strongest=0
 for(let k=1;k<=last;k++)if(spectra[0][k]>spectra[0][strongest])strongest=k
 inspect(chart.dataset.bin===undefined?strongest:+chart.dataset.bin)
}
function processingPlan(preset=false){
 let dt=$('dtp').value?num('dtp'):1,opt=traceOptions(dt)
 if(opt.attr<7){
  const error=filterError(dt,opt)
  if(error)return warn(error)
 }
 opt.intervalKnown=!!$('dtp').value&&!D.depthStep
 const selected=opt.attr
 opt.attr=kernelFor(selected)
 if(opt.attr<7&&Math.min(D.n-1,opt.agc)>2000000)return warn('Reduce the AGC window.')
 const p=[5,13].includes(opt.attr)?100:num('percent')
 if(!(p>0&&p<=100))return warn('Choose a clip percentile above 0 and up to 100')
 if(opt.attr>=14){
  opt=slopeSettings(opt.attr)
  if(typeof opt==='string')return warn(opt)
  if(!preset&&opt.lag>maxSlopeLag())return warn('Reduce the search limit or load a smaller region.')
 }else if(opt.attr>=12){
  opt=spectralSettings()
  if(!opt)return warn($('spectralInfo').textContent)
  if(!preset&&spectralCostExceeded(D,opt.radius))return warn('Reduce the radius or load a smaller region for spectral analysis.')
 }else if(opt.attr>=7){
  const radius=num('windowRadius')
  if(!$('windowRadius').value||!Number.isInteger(radius)||radius<0||radius>=D.n)return warn('Radius must be a whole number from 0 to '+(D.n-1))
  if(radius>2000000)return warn('Window workspace exceeds 80 MB. Choose a smaller radius.')
  opt={attr:opt.attr,radius,gate:gateSpec(),webgpu:opt.attr===7&&num('computeMode')===1}
  if(opt.attr===7||opt.attr===11){
   opt.minValid=gateCoverage()
   if(opt.minValid===null)return warn(coverageError)
  }
  dt=1
  if(selected===16){
   const limit=$('gainLimit').valueAsNumber
   if(!(limit===0||limit>=1))return warn('Choose zero or a gain limit of at least 1.')
   opt.agcMode=true;opt.gainLimit=limit;opt.webgpu=false
  }
  if(opt.attr===11){
   if(lineAttribute(selected)){
    if(D.gatherOnly||(!preset&&!volume&&!$('lineOrdered').checked))return warn(lineOrderError)
    if(volume?!regularLine(X)||X.length<3:D.count<3)return warn('At least three regularly spaced traces are required.')
    opt.grid=volume?G:null
    opt.width=volume?X.length:D.count
    opt.minBins=3;opt.line=true;opt.discontinuity=selected===19
   }else{
    opt.discontinuity=selected===18
    if(!volume||!regularLine(X)||!regularLine(Y))return warn('3D semblance requires a regular inline and crossline grid with unique bins')
    opt.minBins=num('minBins')
    if(!Number.isInteger(opt.minBins)||opt.minBins<2||opt.minBins>9)return warn(binError)
    opt.grid=G;opt.width=X.length
    if($('useMargins')?.checked)opt.margins=inlineMargins(D)
   }
  }
 }
 if(D.depthStep&&([1,2].includes(opt.attr)||opt.agc||opt.timeGain||opt.low||opt.high||opt.notch||opt.attr===6))return warn('Time processing is unavailable for depth data')
 if(timingIssue||D.variable)return warn('Requires uniform trace lengths and timing')
 return {dt,opt,p,selected}
}
function applyProcess(){
 const plan=processingPlan()
 if(!plan)return
 const {dt,opt,p,selected}=plan
 const d=D,source=d.values,label=(opt.attr>=14?attributeNames[opt.attr]+' · ±'+opt.lag:opt.attr>=12?(opt.attr===13?"Phase ° · ":"")+opt.hz.toFixed(3)+" Hz · Hann":attributeNames[selected])+(opt.attr>=7?' · '+(2*opt.radius+1)+' samples':' · processed')
 stopProcessor()
 const batched=opt.attr>=3&&opt.attr<=15
 if(batched&&volume&&opt.attr===7)opt.mapGates=true
 if(batched)opt.batch=(opt.attr===11&&!opt.line||opt.attr>=14)?volumeBatchPlan(d,opt.grid,opt.width,opt.margins?.bytes):
  traceBatchPlan(d,opt.line,opt.grid,opt.webgpu)
 const kernels=batched?[startTraceBatches,volumeTile,readMargins,percentClip,analyticWorkspace,analyticVolume,hannWeights,spectralVolume]:
  [readMargins,runTransform,hannWeights,spectralVolume,transform]
 if(opt.webgpu)kernels.push(openRmsDevice,rmsChecks,classifyRmsTile)
 const code=[fft,semblanceBins,windowAttribute,filterWeights,slopePeak,slopeTrace,slopeVolume,...kernels].join('\n')
 const url=URL.createObjectURL(new Blob([code,batched?'\nonmessage=startTraceBatches':'\nonmessage=runTransform']))
 const worker=processor=new Worker(url)
 URL.revokeObjectURL(url)
 let fallback='',advance
 function fail(message){
  if(worker!==processor)return
  stopProcessor();say('Processing stopped · '+message)
 }
 worker.onmessage=({data})=>{
  if(worker!==processor)return
  if(D!==d||source!==d.values)return fail('Survey changed.')
  if(data.failure!=null)return fail(data.failure)
  if(data.fallback){fallback=data.fallback;say('Retrying on CPU · '+fallback)}
  if(batched&&data.buffer){
   try{advance(data)}catch(error){fail(error.message)}
   return
  }
  if(batched&&data.result?.length!==d.count*d.n)return fail('Incomplete result.')
  if(opt.mapGates&&data.flags?.length!==Math.ceil(source.length/4))return fail('Incomplete gate map.')
  if(data.checks)opt.rmsChecks=data.checks
  stopProcessor()
  if(!backup)originalClip=clip
  processed=backup=data.result
  newClip=clip=batched?data.threshold:percentClip(processed,p)
  if(data.slopeQC)opt.slopeQC=data.slopeQC
  if(data.flags){gateFlags.set(backup,data.flags);opt.gateQC=data.gateQC}
  if(data.gainQC)opt.gainQC=data.gainQC
  if(data.spectralQC)opt.spectralQC=data.spectralQC
  recordResult(selected,opt,dt,data.engine,newClip)
  if(opt.attr===14&&opt.margins){
   slopeMargins.set(processed,opt.margins.rows.map(marginLabel))
  }
  if(opt.minBins)semblanceResults.set(processed,{line:opt.line,radius:opt.radius,minBins:opt.minBins,minValid:opt.minValid,margin:data.margin})
  delete $('linkedReadout').dataset.summary
  pipeline=processLabel=label+(opt.agcMode?(opt.gainLimit?' · limit '+opt.gainLimit+'×':' · unlimited'):'')+(opt.margins?' · adjacent IL':'')+(opt.minBins?' · ≥'+opt.minBins+' bins':'')+(opt.minValid?' · ≥'+opt.minValid+(opt.minBins?'% complete':'% valid'):'')+(opt.webgpu?' · '+data.engine:'')
  spatialResult=!!(opt.grid||opt.line);summary();paint()
  say(data.engine+' complete'+(fallback?' · '+fallback:'')+' · B toggles original')
 }
 worker.onerror=e=>fail(e.message)
 worker.onmessageerror=()=>fail('Worker transfer failed.')
 try{
  if(batched)advance=submitTraceBatches(worker,d,dt,opt,fail,p)
  else worker.postMessage([d.values,d.n,dt,opt])
 }catch(error){fail(error.message);return warn(error.message)}
 closeLab()
 $('cancelProcessing').hidden=false
 say(batched?'':'Processing traces…')
}
function toggleProcess(){
 if(!backup)return warn('Apply processing first')
 processed=processed?null:backup;clip=processed?newClip:originalClip;pipeline=processed?processLabel:'Original';summary();paint();closeLab()
}
function clearProcess(){stopProcessor();if(backup)clip=originalClip;backup=processed=null;pipeline='';summary();paint();closeLab()}
function spectrum(){
 if(timingIssue||D.variable)return warn('Resolve conflicting timing or trace lengths before spectral analysis.')
 const spatial=!!D.depthStep, indexed=!spatial&&!D.dt

 panel('Frequency analysis',`<div class=row>Trace ${trace+1} ${input('freqdt',spatial?'Spacing m':indexed?'Spacing in samples':'Interval ms',spatial?Math.abs(D.depthStep):traceStep(trace))} ${choice('spec',['Single trace','Mean of selection','Spectrogram','F–K • selection order'])}<button onclick="drawSpec()">Calculate</button></div><canvas width=900 height=400 id=sp></canvas><p id=spInfo></p><button onclick="$('sp').toBlob(b=>download(b,'spectrum.png'))">Save PNG</button>`)
 drawSpec()
}
function drawSpec(){
 const unit=D.depthStep?'cycles/m':D.dt?'Hz':'cycles/sample'
 const dt=num('freqdt')*(D.dt?1:1000),kind=num('spec'),el=$('sp'),g=el.getContext('2d'),n=D.n
 if(!(dt>0)||n<4)return warn('Need a positive sample interval and at least four samples')
 if(kind==1&&timingIssue)return warn('Choose a consistent sample interval before averaging')
 let N=2**Math.ceil(Math.log2(kind==2?Math.min(128,n):n)),m=kind==3?2**Math.ceil(Math.log2(Math.min(256,pool.length))):1
 if(N*m>4194304)return warn('Reduce the trace count for F–K')
 function spec(j,start=0){
  let r=new Float64Array(N),i=new Float64Array(N),len=Math.min(N,n-start)
  for(let k=0;k<len;k++)r[k]=(amp(j,k+start)||0)*(.5-.5*Math.cos(2*Math.PI*k/(len-1)))
  fft(r,i);return [r,i]
 }
 let peaks=0,at=0,sums=new Float64Array(N/2+1),grid=[]
 if(kind==3){
  let pairs=pool.slice(0,m).map(j=>spec(j))
  for(let x=0;x<m;x++)grid.push(new Float32Array(N/2+1))
  for(let k=0;k<=N/2;k++){
   let r=new Float64Array(m),i=new Float64Array(m)
   pairs.forEach(([a,b],x)=>{r[x]=a[k];i[x]=b[k]});fft(r,i)
   for(let x=0;x<m;x++)grid[(x+Math.floor(m/2))%m][k]=Math.hypot(r[x],i[x])
  }
 }else{
  let ids=kind==1?pool:[trace],steps=kind==2?Math.max(1,Math.min(512,n-N+1)):1
  for(let j of ids)for(let x=0;x<steps;x++){
   let [r,i]=spec(j,Math.floor(x*(n-N)/Math.max(1,steps-1))),col=new Float32Array(N/2+1)
   for(let k=0;k<=N/2;k++){col[k]=Math.hypot(r[k],i[k]);sums[k]+=col[k]/ids.length}
   if(kind==2)grid.push(col)
  }
 }
 g.fillStyle='#0a1019';g.fillRect(0,0,900,400);g.fillStyle='#dcebf4';g.font='16px monospace'
 if(kind<2){
  sums.forEach((a,k)=>{if(a>peaks){peaks=a;at=k}})
  g.beginPath();sums.forEach((v,k)=>g.lineTo(50+805*k/(N/2),345-310*v/(peaks||1)));g.strokeStyle='#52e2cc';g.stroke()
  for(let k=0;k<=5;k++)g.fillText((100*k/dt).toFixed(D.dt?1:4),40+161*k,375)
  $('spInfo').textContent='Frequency ('+unit+') · normalized Hann amplitude · peak '+(1000*at/(N*dt)).toFixed(D.dt?2:5)+' '+unit
 }else{
  let colors=ramp(ramps[3]).map(a=>'rgb('+a+')')
  for(let col of grid)for(let v of col)peaks=Math.max(peaks,v)
  grid.forEach((col,x)=>{for(let k=0;k<col.length;k+=Math.ceil(col.length/320)){g.fillStyle=colors[Math.round(1023*Math.sqrt(col[k]/(peaks||1)))];g.fillRect(75+x*800/grid.length,340-k*310/col.length,Math.ceil(800/grid.length),Math.ceil(310/col.length)+1)}})
  g.fillStyle='white';g.fillText((500/dt).toFixed(D.dt?1:4),4,35);g.fillText('0 '+unit,4,345)
  $('spInfo').textContent=kind==3?'Spatial frequency −0.5 to <0.5 cycles/trace · first '+Math.min(256,pool.length)+' selected traces · assumes uniform spacing':'Window centers along trace · '+N+' samples/window'
 }
}
function linePanel(){
 panel('Lines & picks',`<p>Click a section to inspect a trace. Shift-click without dragging to pick a sample. Pick positions are in sample index space.</p>
 <div class=row><button onclick="savePicks()">Picks CSV</button><button onclick="clearCurrent();paint();closeLab()">Clear picks</button></div>
 <div class=row>${input('percentPeak','First break · % of trace peak',20)}<button onclick="autoPick()">Pick selection</button></div>
 ${volume?'<p>Random line through the 3D grid. Enter inline, crossline pairs on separate lines.</p><textarea id=vertices rows=4>'+Y[0]+','+X[0]+'\n'+Y.at(-1)+','+X.at(-1)+'</textarea><button onclick="makeLine()">Open section</button>':''}`)
}
function autoPick(){
 rememberPicks()
 let pct=num('percentPeak')/100;if(!(pct>0&&pct<=1))return warn('Choose 1–100%')
 for(let j of pool){
  let peak=0;delete picks[j]
  for(let k=0;k<D.n;k++)peak=Math.max(peak,Math.abs(amp(j,k)||0))
  if(peak)for(let k=0;k<D.n;k++)if(Math.abs(amp(j,k))>=pct*peak){picks[j]=k;break}
 }
 closeLab();if(tab!=1){sectionType=3;switchTab(1)}else paint()
}
function savePicks(){let s='Trace,Sample,Time_ms\n';picks.forEach((z,j)=>s+=[metric(j,-1),z,D.dt||!D.shape&&val(j,17)?traceStart(j)+z*traceStep(j):''].join(',')+'\n');download(new Blob([s]),'picks.csv')}
function makeLine(){
 let nodes=$('vertices').value.trim().split(/\n/).map(s=>s.split(',').map(Number)).map(([y,x])=>[Y.indexOf(y),X.indexOf(x)])
 if(nodes.length<2||nodes.some(v=>v.includes(-1)))return warn('Use inline and crossline numbers present in this volume')
 let ids=[]
 for(let k=1;k<nodes.length;k++){
  let [a,b]=nodes[k-1],[u,v]=nodes[k],s=Math.max(Math.abs(a-u),Math.abs(b-v))
  for(let i=k==1?0:1;i<=s&&s;i++)ids.push(at(Math.round(b+(v-b)*i/s),Math.round(a+(u-a)*i/s)))
 }
 if(!ids.length)return warn('Line has no length')
 pathIds=ids;sectionType=5;closeLab();switchTab(1)
}
document.addEventListener('keydown',e=>{
 if(lab.open||$('dlg').open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.metaKey)return
 if(e.key.toLowerCase()=='b'&&backup)toggleProcess()
 if(e.key=='Home')reset()
 if(tab===0&&[0,2,4].includes($('mode').selectedIndex)&&['ArrowUp','ArrowDown'].includes(e.key)){
  e.preventDefault();moveAxis('Z',Z+(e.key==='ArrowDown'?1:-1));return
 }
 if(['ArrowLeft','ArrowRight'].includes(e.key)){
  let dir=e.key=='ArrowLeft'?-1:1
  if(tab==5){linkTrace(Math.max(0,Math.min(D.count-1,trace+dir)));switchTab(5)}
  else{let key=tab==0?(e.shiftKey?'B':e.altKey?'Z':'A'):['A','B','S','','Z'][sectionType];if(key&&$('r'+key))moveAxis(key,+$('r'+key).value+dir)}
 }
})
function mlPanel(){
 panel('Prediction layer',`<p>Choose a co-registered NumPy, ZGY, RSF or Parquet layer. For a 3D prediction use ascending [inline, crossline, sample]. Confirm spatial alignment before interpreting.</p>
 <input type=file id=layer accept=".npy,.npz,.bin,.raw,.zgy,.rsf,.parquet"><div class=row>${input('level','Threshold',threshold)} ${input('alpha','Opacity 0–1',opacity)}</div>
 <div class=row><button class=primary onclick="applyLayer()">Apply to section</button><button onclick="overlayData=null;summary();paint();closeLab()">Remove</button></div><p>Yellow marks values at or above threshold in density and overlay sections. Export training data from the Export panel.</p>`)
}
function applyLayer(){
 let f=$('layer').files[0]
 if(num('alpha')<0||num('alpha')>1)return warn('Choose opacity between 0 and 1')
 opacity=num('alpha');threshold=num('level')
 if(f){closeLab();openFile(f,0,true)}else if(overlayData){closeLab();switchTab(1)}else warn('Select an array')
}
function attach(d){
 if(!d.shape||d.n!=D.n||d.count!=D.count)return warn('Array must match trace count and sample count')
 if(d.format||d.shape.length===3){
  try{
   const {indices}=registerReference(d)
   const mapped=new Float32Array(d.values.length)
   indices.forEach((k,j)=>mapped.set(d.values.subarray(k*D.n,(k+1)*D.n),j*D.n))
   overlayData=mapped
  }catch(e){return warn(e.message)}
 }else overlayData=d.values
 overlayName=d.name
 summary();switchTab(1);say('Prediction overlay • yellow ≥ '+threshold)
}
function npHeader(shape,fmt='<f4'){
 let h="{'descr': '"+fmt+"', 'fortran_order': False, 'shape': ("+shape.join(', ')+(shape.length===1?',':'')+"), }"
 let data=new TextEncoder().encode(h.padEnd(Math.ceil((h.length+11)/64)*64-11,' ')+'\n')
 return new Uint8Array([147,78,85,77,80,89,1,0,data.length&255,data.length>>8,...data])
}
let pendingArray
async function convertArray(f,overlay){
 pendingArray={f,overlay}
 if(!/\.npz$/i.test(f.name)){
  panel('Raw binary array','<p>Enter dimensions in storage order, samples last. No header or padding.</p><div class=row><input id=dims placeholder="60,300,1000">'+choice('rawtype',['<f4','>f4','<f8','>f8','<i2','>i2','|u1'])+'<button onclick="rawArray()">Open</button></div>')
  return
 }
 try{
  let tail=new DataView(await f.slice(Math.max(0,f.size-65557)).arrayBuffer()),end=tail.byteLength-22
  while(end>=0&&tail.getUint32(end,true)!=0x06054b50)end--
  if(end<0)throw Error('Invalid NPZ directory')
  let start=tail.getUint32(end+16,true),length=tail.getUint32(end+12,true)
  if(length>8388608)throw Error('Directory too large')
  let d=new DataView(await f.slice(start,start+length).arrayBuffer()),entries=[]
  for(let p=0;p<length;){
   if(d.getUint32(p,true)!=0x02014b50)throw Error('Invalid archive')
   let len=d.getUint16(p+28,true),name=new TextDecoder().decode(new Uint8Array(d.buffer,p+46,len))
   if(name.endsWith('.npy'))entries.push({name,method:d.getUint16(p+10,true),len:d.getUint32(p+20,true),size:d.getUint32(p+24,true),pos:d.getUint32(p+42,true),crc:d.getUint32(p+16,true)})
   p+=46+len+d.getUint16(p+30,true)+d.getUint16(p+32,true)
  }
  if(!entries.length)throw Error('No NumPy arrays found')
  if(entries.some(e=>e.name==='seis3d_gate_json.npy')&&entries.some(e=>e.name==='peak_abs.npy'))
   throw Error('Gate maps contain grid cells. Open this NPZ in Python or use Trace gate → Compare.')
  pendingArray.entries=entries;panel('Choose an array','<div class=row><select id=entry></select><button onclick="unpack()">Open</button></div>')
  entries.forEach((e,i)=>$('entry').add(new Option(e.name,i)))
 }catch(e){warn(e.message)}
}
function rawArray(){
 let {f,overlay}=pendingArray,shape=$('dims').value.split(',').map(Number),fmt=$('rawtype').selectedOptions[0].text
 if(![2,3].includes(shape.length)||!shape.every(x=>Number.isSafeInteger(x)&&x>0)||shape.reduce((a,b)=>a*b)*Number(fmt.at(-1))!=f.size)return warn('Dimensions do not match file size')
 closeLab();openFile(new File([npHeader(shape,fmt),f],f.name+'.npy'),0,overlay)
}
const crcTable=Int32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i})
async function unpack(){
 try{
  let {f,overlay,entries}=pendingArray,{name,method,len,size,pos,crc}=entries[num('entry')]
  if(![0,8].includes(method)||size>192000000)throw Error('Choose an array under 192 MB with stored or deflate compression')
  let h=new DataView(await f.slice(pos,pos+30).arrayBuffer()),start=pos+30+h.getUint16(26,true)+h.getUint16(28,true)
  let stream=f.slice(start,start+len).stream()
  if(method)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
  let reader=stream.getReader(),chunks=[],total=0,sum=-1
  while(true){let {done,value}=await reader.read();if(done)break;total+=value.length;if(total>size){reader.cancel();throw Error('Invalid size')}chunks.push(value);for(let byte of value)sum=(sum>>>8)^crcTable[(sum^byte)&255]}
  if(total!=size||(~sum>>>0)!=crc)throw Error('NPZ checksum mismatch')
  closeLab();openFile(new File(chunks,name),0,overlay)
 }catch(e){warn(e.message)}
}
function exportShape(n){
 const fallback=[pool.length,n]
 if(!volume||pool.length<2)return fallback
 const y0=val(pool[0],20),x0=val(pool[0],21)
 let w=pool.findIndex(j=>val(j,20)!==y0)
 if(w<1||pool.length%w)return fallback
 const a=Y.indexOf(y0),b=X.indexOf(x0)
 if(a<0||b<0||!pool.every((j,i)=>val(j,20)===Y[a+Math.floor(i/w)]&&val(j,21)===X[b+i%w]))return fallback
 return [pool.length/w,w,n]
}
// Validate labels in output order. Sorting bins here would detach them from samples.
function exportAxes(start,n){
 const step=D.depthStep??D.dt,origin=(D.depthOrigin??originTime)+start*step
 if(D.preview||timingIssue||D.variable||D.intervalConflicts||D.lengthConflicts||!(step>0)||
    !Number.isFinite(step)||!Number.isFinite(origin)||!Number.isFinite(origin+(n-1)*step)||origin+step<=origin)
  throw Error('Paired export requires uniform, known time or depth sampling without header conflicts.')
 if(D.shape){
  if(!D.options?.axes&&!(D.format==='ZGY'&&!D.indexAxes)&&!D.bins)
   throw Error('Physical grid labels are unavailable. Use NumPy and Trace map instead.')
 }else{
  if(D.options?.interval&&pool.some(j=>val(j,17)&&Math.abs(val(j,17)-step*1000)>1e-6))
   throw Error('Trace intervals conflict with the override. Verify timing before exporting axes.')
  const sort=D.bin?new DataView(D.bin).getInt16(28,D.little):0
  if(D.demo||D.gatherOnly||D.su&&!D.mapping||(!D.gridConfirmed&&sort!==4)||assessHeaders(sort).conflict)
   throw Error('Verify stacked geometry in Survey scan. Gather headers cannot be preserved in this pair.')
 }
 if(pool.length<2||pool.some((j,i)=>i&&j<=pool[i-1]))
  throw Error('Select at least two traces in original loaded order without repeats.')
 const y=val(pool[0],20),x=val(pool[0],21)
 const split=pool.findIndex(j=>val(j,20)!==y)
 const width=split<0?pool.length:split,height=pool.length/width
 const dx=val(pool[1],21)-x,dy=split<0?D.options?.axes?.inline[1]??1:val(pool[split],20)-y
 if(width<2||!Number.isInteger(height)||!dx||!dy||
    ![x,y,dx,dy,dx*(width-1),dy*(height-1)].every(Number.isSafeInteger))
  throw Error('Choose a regular integer grid with at least two crosslines per inline.')
 for(let i=0;i<pool.length;i++){
  const il=y+Math.floor(i/width)*dy,xl=x+i%width*dx
  if(!Number.isSafeInteger(il)||!Number.isSafeInteger(xl)||val(pool[i],20)!==il||val(pool[i],21)!==xl)
   throw Error('Irregular or repeated grid position at output trace '+(i+1)+'. Use NumPy and Trace map instead.')
 }
 return {schema:'seis3d.axes.v1',shape:height===1?[width,n]:[height,width,n],
  inline:[y,dy],crossline:[x,dx],vertical:[origin,step,D.depthStep?'m':'ms']}
}

// Stored ZIP32 members. Compute checksums across blocks without joining sample buffers.
function numpyPair(parts,axes){
 return storedArchive([['survey.npy',parts],['survey.npy.json',[new TextEncoder().encode(JSON.stringify(axes,null,2))]]])
}
function storedArchive(members){
 const encoder=new TextEncoder(),body=[],directory=[]
 let offset=0,size=0
 for(const [name,blocks] of members){
  let sum=-1,length=0
  for(const block of blocks){
   const bytes=block instanceof Uint8Array?block:new Uint8Array(block)
   length+=bytes.length
   for(let i=0;i<bytes.length;i++)sum=(sum>>>8)^crcTable[(sum^bytes[i])&255]
  }
  const file=encoder.encode(name),local=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46))
  local.setUint32(0,0x04034b50,true)
  local.setUint16(4,20,true)
  local.setUint16(12,33,true) // DOS date 1980-01-01
  local.setUint32(14,~sum,true)
  local.setUint32(18,length,true)
  local.setUint32(22,length,true)
  local.setUint16(26,file.length,true)
  entry.setUint32(0,0x02014b50,true)
  entry.setUint16(4,20,true)
  new Uint8Array(entry.buffer,6,26).set(new Uint8Array(local.buffer,4))
  entry.setUint32(42,offset,true)
  body.push(local,file,...blocks)
  directory.push(entry,file)
  offset+=30+file.length+length
  size+=46+file.length
 }
 const end=new DataView(new ArrayBuffer(22))
 end.setUint32(0,0x06054b50,true)
 end.setUint16(8,members.length,true)
 end.setUint16(10,members.length,true)
 end.setUint32(12,size,true)
 end.setUint32(16,offset,true)
 return new Blob([...body,...directory,end],{type:'application/zip'})
}
// Gate maps follow the displayed grid, including holes, independently of trace selection.
function gateExportMeta(){
 if(!sameGate(gateCache))throw Error('Wait for the active gate map to finish.')
 if(D.variable||D.preview||timingIssue||D.intervalConflicts||D.lengthConflicts||
    D.options?.interval&&!D.shape&&G.some(j=>j>=0&&val(j,17)&&Math.abs(val(j,17)-D.dt*1000)>1e-6))
  throw Error('Resolve trace length and timing conflicts before exporting maps.')
 if(![X,Y].every(axis=>axis.every((v,i)=>Number.isFinite(v)&&(!i||v>axis[i-1]))))
  throw Error('Map export requires distinct, finite grid labels.')
 const {a,b,missing,incomplete}=gateCache
 const vertical=D.depthStep?{unit:'m',origin:D.depthOrigin??0,step:D.depthStep}:
  D.dt?{unit:'ms',origin:originTime,step:D.dt}:{unit:'sample',origin:0,step:1}
 const atSample=k=>vertical.origin+k*vertical.step
 if(!(vertical.step>0)||![atSample(a),atSample(b)].every(Number.isFinite)||atSample(a+1)<=atSample(a)||atSample(b-1)>=atSample(b))
  throw Error('Invalid sampling. Check the vertical axis.')
 const method=processed&&resultMethods.get(processed)
 const axes=D.demo?'synthetic':D.options?.axes?'NumPy sidecar':D.bins?'bin labels':
  D.format==='ZGY'?(D.indexAxes?'ZGY with index fallback':'ZGY annotations'):D.shape?'indices':'trace headers'
 return {schema:'seis3d.gate-maps.v1',version:'4.64.0',scope:'loaded grid',shape:[Y.length,X.length],
  order:['inline','crossline'],axes,
  buffer:processed?'processed':'original',quantity:sampleQuantity(),
  processing:processed?{label:pipeline,method:method?.method,unit:method?.unit,parameters:method?.parameters}:null,
  samplesPerTrace:D.n,gate:{center:Z,radius:gateRadius,first:a,last:b,indexBase:0,inclusive:true},
  vertical:{...vertical,first:atSample(a),last:atSample(b)},sourceTrace:{base:1,missing:0},
  status:{0:'complete',1:'missing',2:'incomplete'},counts:{complete:G.length-missing-incomplete,missing,incomplete}}
}
function gridArchive(meta,jsonName,status,fields){
 // Preserve typed array byte order. ZIP headers are always little endian.
 const members=[],order=new Uint8Array(new Uint16Array([1]).buffer)[0]?'<':'>'
 function array(name,shape,values,fmt){
  const bytes=new Uint8Array(values.buffer,values.byteOffset,values.byteLength)
  members.push([name+'.npy',[npHeader(shape,fmt==='u1'?'|u1':order+fmt),bytes]])
 }
 const ids=new Float64Array(G.length)
 for(let i=0;i<G.length;i++){
  const j=G[i]
  if(j<0)continue
  ids[i]=sourceId(j)
  if(!Number.isSafeInteger(ids[i])||ids[i]<1)throw Error('Source trace number is out of range.')
 }
 const json=new TextEncoder().encode(JSON.stringify(meta))
 array(jsonName,[json.length],json,'u1')
 array('inline',[Y.length],Float64Array.from(Y),'f8')
 array('crossline',[X.length],Float64Array.from(X),'f8')
 array('source_trace',meta.shape,ids,'f8')
 array('status',meta.shape,status,'u1')
 for(const [name,data] of fields)array(name,meta.shape,data,'f4')
 return storedArchive(members)
}
// A local cursor keeps the survey unchanged until the reviewer chooses Locate.
function rmsPanel(probe=null){
 const result=backup,flags=gateFlags.get(result),method=resultMethods.get(result)
 if(!volume||!flags)return warn('Apply Window RMS or RMS AGC on a grid.')
 const {radius,minValid,gainLimit,gainQC}=method.parameters
 const axis=timingIssue||D.variable?{origin:0,step:1,unit:'sample'}:method.scope.vertical
 const nx=X.length,ny=Y.length,n=D.n,raw=D.values
 const labels=['Accepted','Gain limited','Zero RMS','Low coverage','Missing center','No trace']
 const colors=['#177e80','#ffb53a','#9482de','#d05385','#6c203c','#9999a4']
 const limit=method.threshold||1,scale=gainQC?{min:-limit,max:limit,colors:slopeColors,lut:slopeLut}:{...normalizedScale,max:limit}
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(6)):'—'
 const coord=k=>fmt(axis.origin+k*axis.step)
 const clamp=(a,size)=>Math.max(0,Math.min(size-1,a))
 let x=clamp(B,nx),y=clamp(A,ny),z=clamp(Z,n),counts,bitmap,lo,hi,dx,reference,previous
 if(probe){
  x=X.indexOf(val(probe.traceIndex,21));y=Y.indexOf(val(probe.traceIndex,20));z=probe.sample
  if(x<0||y<0||at(x,y)!==probe.traceIndex)return warn('This trace is outside the loaded grid.')
 }
 function status(j){
  if(j<0)return 5
  const i=j*n+z
  return Number.isFinite(raw[i])?(flags[i>>>2]>>((i&3)*2))&3:4
 }
 const first=()=>Math.max(0,z-radius),last=()=>Math.min(n-1,z+radius)
 panel('RMS gate map',`<div id=rmsDesk>
 <div class=scopeLine><strong>${method.method} · Layer B</strong>${escapeText(method.engine)} · ${2*radius+1} samples · ≥ ${minValid}% valid
 ${gainQC?(gainLimit?' · Limit '+gainLimit+'×':' · Unlimited gain'):''}<span class=push>Loaded grid · ${ny} IL × ${nx} XL</span></div>
 <div id=rmsBar class=row><label>Display <select id=rmsMode><option>Gate status</option><option>Layer B values</option></select></label>
 <label>Sample <input type=number min=0 max=${n-1} step=1 id=rmsZ></label>
 <button id=rmsPrev aria-label="Previous sample">−</button><button id=rmsNext aria-label="Next sample">+</button>
 <strong id=rmsLevel></strong><small class=push>Click a bin or use arrow keys</small></div>
 <div id=rmsGrid><div>
 <canvas id=rmsSlice tabindex=0 aria-label="Crossline by inline. Use arrows to inspect bins."></canvas>
 <div class=row id=rmsScale></div></div>
 <div><div class=row><strong>Slice counts</strong><small class=push>Click to find next bin</small></div>
 <div id=rmsLegend>${labels.map((label,i)=>`<button><i style="background:${colors[i]}"></i>${label}<b></b></button>`).join('')}</div>
 <div id=rmsRead role=status></div></div></div>
 <div class=row><strong id=rmsTraceName></strong><small class=push>Click a trace to move the gate</small>
 <select id=rmsSpan aria-label="Trace span"><option value=257>257 samples</option><option value=65>65 samples</option><option value=0>Whole trace</option></select></div>
 <canvas id=rmsTraces tabindex=0 aria-label="Original and layer B. Left or right steps one sample."></canvas>
 <div class=actions><button onclick="closeLab()">Close</button><button onclick="resultPanel()">Result QC</button>
 <small id=rmsSaved role=status class=push></small><button id=rmsSave>Save slice NPZ</button><button class=primary id=rmsLocate>Locate in survey</button></div></div>`)
 const map=$('rmsSlice'),plot=$('rmsTraces'),legend=[...$('rmsLegend').children],field=$('rmsZ')
 const left=66,top=29,width=()=>map.clientWidth-left-8,height=()=>map.clientHeight-top-4
 function drawMap(){
  const w=width(),h=height(),d=devicePixelRatio||1
  if(w<=0||h<=0)return
  map.width=Math.round(map.clientWidth*d);map.height=Math.round(map.clientHeight*d)
  const ctx=map.getContext('2d')
  ctx.scale(d,d);ctx.imageSmoothingEnabled=false
  ctx.drawImage(bitmap,left,top,w,h)
  ctx.fillStyle=theme[5];ctx.font='12px sans-serif'
  ctx.textAlign='right';ctx.fillText('IL  /  XL',left-8,16)
  const cx=k=>left+w*(k+.5)/nx,cy=k=>top+h*(k+.5)/ny
  const cols=Math.min(nx-1,Math.max(1,Math.floor(w/88))),rows=Math.min(ny-1,Math.max(1,Math.floor(h/40)))
  for(let i=0;i<=cols;i++){
   const k=Math.round(i*(nx-1)/(cols||1))
   ctx.textAlign=!cols?'center':i===0?'left':i===cols?'right':'center'
   ctx.fillText(X[k],cx(k),16,78)
  }
  ctx.textAlign='right'
  for(let i=0;i<=rows;i++){
   const k=Math.round(i*(ny-1)/(rows||1))
   ctx.fillText(Y[k],left-8,cy(k)+3,56)
  }
  for(const [color,size] of [['#111a27',3],['#fff',1]]){
   ctx.strokeStyle=color;ctx.lineWidth=size
   ctx.beginPath();ctx.arc(cx(x),cy(y),7,0,2*Math.PI)
   for(const sign of [-1,1]){
    ctx.moveTo(cx(x)+sign*8,cy(y));ctx.lineTo(cx(x)+sign*18,cy(y))
    ctx.moveTo(cx(x),cy(y)+sign*8);ctx.lineTo(cx(x),cy(y)+sign*18)
   }
   ctx.stroke()
  }
 }
 function inspect(){
  drawMap()
  const j=at(x,y),code=status(j),start=first(),end=last(),k=j*n+z
  legend.forEach((b,i)=>b.setAttribute('aria-current',i===code))
  $('rmsLocate').disabled=j<0
  $('rmsTraceName').textContent='IL '+Y[y]+'  ·  XL '+X[x]+(j<0?'':'  ·  Source trace '+sourceId(j))
  let valid=0,energy=0
  if(j>=0)for(let t=start;t<=end;t++){
   const v=raw[j*n+t]
   if(Number.isFinite(v)){valid++;energy+=v*v}
  }
  $('rmsRead').textContent=labels[code]+' · Gate '+start+'–'+end+(j<0?'':' · '+valid+'/'+(end-start+1)+' valid\nOriginal '+fmt(raw[k])+'  ·  B '+fmt(result[k]))
  plot.hidden=j<0
  if(j<0)return
  if(!gainQC&&code<2){
   const reference=Math.sqrt(energy/valid)
   const error=reference?Math.abs(result[k]-reference)/reference:result[k]===0?0:Infinity
   $('rmsRead').textContent+='\nDirect RMS '+fmt(reference)+' · Rel. error '+error.toExponential(2)
  }
  if(gainQC&&code<2){
   if(previous!==j){
    let sum=0,count=0
    for(let t=j*n;t<(j+1)*n;t++)if(Number.isFinite(raw[t])){sum+=raw[t]**2;count++}
    reference=Math.sqrt(sum/count);previous=j
   }
   const local=Math.sqrt(energy/valid)
   $('rmsRead').textContent+='\nRMS '+fmt(local)+' · Gain '+fmt(code===1?gainLimit:reference/local)+'×'
  }
  const span=Math.min(n,num('rmsSpan')||n)
  if(hi==null||hi-lo+1!==span||z<lo||z>hi)lo=Math.min(n-span,Math.max(0,z-Math.floor(span/2)))
  hi=lo+span-1
  const rows=[raw,result].map(v=>v.subarray(j*n,j*n+n))
  dx=drawGateTraces(plot,rows,['Original',gainQC?'B · AGC':'B · RMS'],!!gainQC,axis,coord,lo,hi,start,end,z)
 }
 function refresh(){
  field.value=z
  $('rmsSaved').textContent=''
  $('rmsPrev').disabled=!z;$('rmsNext').disabled=z===n-1
  $('rmsLevel').textContent=axis.unit==='sample'?'Index only':coord(z)+' '+axis.unit
  counts=labels.map(()=>0)
  for(const j of G)counts[status(j)]++
  legend.forEach((b,i)=>{
   b.lastElementChild.textContent=counts[i].toLocaleString('en-US')
   b.disabled=!counts[i]
  })
  const key=$('rmsScale')
  if($('rmsMode').selectedIndex===1){
   bitmap=raster(nx,ny,(a,b)=>result[at(a,b)*n+z],true,scale)
   key.innerHTML=`B · ${method.unit} &nbsp; ${fmt(scale.min)} <i style="background:linear-gradient(90deg,${scale.colors.join()})"></i> ${fmt(scale.max)} · Gray = blank`
  }else{
   // Never average categorical codes. Large grids use a representative
   // center per map pixel, while counts and cursor retain every bin.
   bitmap=document.createElement('canvas')
   const u=bitmap.width=Math.min(nx,2200),v=bitmap.height=Math.min(ny,1800)
   const ctx=bitmap.getContext('2d'),img=ctx.createImageData(u,v)
   const rgb=colors.map(c=>c.slice(1).match(/../g).map(h=>parseInt(h,16)).concat(255))
   for(let b=0,p=0;b<v;b++)for(let a=0;a<u;a++,p+=4)
    img.data.set(rgb[status(at(Math.floor((a+.5)*nx/u),Math.floor((b+.5)*ny/v)))],p)
   ctx.putImageData(img,0,0)
   key.textContent='One status per bin · Coverage uses the available gate at trace ends.'
  }
  inspect()
 }
 function move(k){z=clamp(k,n);refresh()}
 function select(a,b){x=clamp(a,nx);y=clamp(b,ny);inspect()}
 map.onclick=e=>select(Math.floor((e.offsetX-left)*nx/width()),Math.floor((e.offsetY-top)*ny/height()))
 map.onkeydown=e=>{
  const step={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]
  if(step){e.preventDefault();e.stopPropagation();select(x+step[0],y+step[1])}
 }
 legend.forEach((b,code)=>b.onclick=()=>{
  for(let i=1;i<=G.length;i++){
   const slot=(y*nx+x+i)%G.length
   if(status(G[slot])===code)return select(slot%nx,Math.floor(slot/nx))
  }
 })
 plot.onclick=e=>move(Math.min(hi,lo+Math.max(0,Math.round((e.offsetX-96)/dx))))
 plot.onkeydown=e=>{
  const k={ArrowLeft:z-1,ArrowRight:z+1,Home:0,End:n-1}[e.key]
  if(Number.isInteger(k)){e.preventDefault();e.stopPropagation();move(k)}
 }
 field.onchange=()=>move(Number.isInteger(field.valueAsNumber)?field.valueAsNumber:z)
 $('rmsPrev').onclick=()=>move(z-1);$('rmsNext').onclick=()=>move(z+1)
 if(probe)$('rmsMode').selectedIndex=1
 $('rmsMode').onchange=refresh;$('rmsSpan').onchange=inspect
 $('rmsLocate').onclick=()=>{
  if(backup!==result||at(x,y)<0)return warn('Reopen the RMS gate map.')
  linkTrace(at(x,y));Z=z
  if(!processed)toggleProcess()
  else closeLab()
  setSceneMode(4)
 }
 $('rmsSave').onclick=()=>{
  try{
   if(backup!==result)throw Error('Result changed. Reopen the RMS gate map.')
   if(G.length>3000000)throw Error('Slice export supports up to 3 million bins. Load a smaller region.')
   const codes=Uint8Array.from(G,status)
   const meta={schema:'seis3d.rms-slice.v1',version:'4.64.0',layer:'B',shape:[ny,nx],order:['inline','crossline'],
    method:method.method,unit:method.unit,engine:method.engine,rmsChecks:method.parameters.rmsChecks,
    vertical:axis,sample:z,gateInclusive:[first(),last()],indexBase:0,
    radius,minValidPercent:minValid,gainLimit:gainLimit??null,statusLabels:labels,counts,sourceTraceBase:1,absentTrace:0}
   const slice=v=>Float32Array.from(G,j=>j<0?NaN:v[j*n+z])
   const file=gridArchive(meta,'seis3d_rms_json',codes,[['original',slice(raw)],['result',slice(result)]])
   download(file,'Seis3D-RMS-'+z+'.npz')
   $('rmsSaved').textContent='Sample '+z+' · '+G.length.toLocaleString('en-US')+' bins prepared'
  }catch(e){warn(e.message)}
 }
 refresh()
 const observer=new ResizeObserver(inspect),stop=lab.stopFit
 observer.observe(map);observer.observe(plot)
 lab.stopFit=()=>{observer.disconnect();stop()}
}
function gateArchive(meta){
 const status=Uint8Array.from(G,(_,i)=>activeGateStatus(i))
 return gridArchive(meta,'seis3d_gate_json',status,
  ['rms','peak_abs','mean_abs'].map((name,i)=>[name,gateCache.maps[i].data]))
}
// Read only the eight stored, numeric NPY members in a gate archive.
// No decompression or object decoding. The caller bounds file size before reading.
function readGateArchive(buffer,expected){
 const zip=new DataView(buffer),end=zip.byteLength-22,decoder=new TextDecoder('utf-8',{fatal:true})
 const u16=p=>zip.getUint16(p,true),u32=p=>zip.getUint32(p,true)
 const text=(p,n)=>decoder.decode(new Uint8Array(buffer,p,n))
 function check(ok,reason='Invalid gate archive. Choose a stored Seis3D gate NPZ.'){
  if(!ok)throw Error(reason)
 }
 check(end>0&&u32(end)===0x06054b50&&!u32(end+4)&&u16(end+8)===8&&u16(end+10)===8&&!u16(end+20))
 let pos=u32(end+16),next=0
 const directory=pos,parts=new Map()
 check(directory+u32(end+12)===end)
 for(let i=0;i<8;i++){
  check(pos+46<=end&&u32(pos)===0x02014b50)
  const offset=u32(pos+42),length=u32(pos+24),n=u16(pos+28),crc=u32(pos+16)
  check(n<=64&&pos+46+n<=end&&offset===next&&offset+30<=directory&&u32(offset)===0x04034b50)
  const name=text(pos+46,n)
  check(!parts.has(name)&&u16(offset+26)===n&&text(offset+30,n)===name)
  check(!u32(pos+8)&&!u32(offset+6)&&u32(pos+20)===length&&u32(offset+14)===crc,
    'Use the uncompressed NPZ from Export maps or numpy.savez.')
  const start=offset+30+n+u16(offset+28)
  next=start+length
  check(length>=10&&next<=directory)
  const bytes=new Uint8Array(buffer,start,length)
  let sum=-1
  for(let k=0;k<length;k++)sum=(sum>>>8)^crcTable[(sum^bytes[k])&255]
  check((~sum>>>0)===crc,'Checksum mismatch. Export the reference again.')
  parts.set(name,{start,length})
  pos+=46+n+u16(pos+30)+u16(pos+32)
 }
 check(pos===end&&next===directory)
 function array(name,fmt,shape){
  const part=parts.get(name+'.npy'),start=part?.start
  check(start!=null&&zip.getUint8(start)===147&&text(start+1,5)==='NUMPY'&&u16(start+6)===1)
  const size=u16(start+8),length=part.length-10-size
  check(size<=512&&length>=0)
  const match=/^\{'descr': '([<>|][fu][148])', 'fortran_order': False, 'shape': \((\d+), *(\d*)\), *\} *\n$/.exec(text(start+10,size))
  check(match&&match[1].slice(1)===fmt&&(fmt==='u1'?match[1][0]==='|':match[1][0]!=='|'),'Unsupported NPY layout in '+name+'.')
  const dims=match[3]?[+match[2],+match[3]]:[+match[2]]
  const count=dims.reduce((a,b)=>a*b)
  check(count*Number(fmt[1])===length)
  if(shape)check(shape.length===dims.length&&shape.every((n,i)=>n===dims[i]),'Grid shape differs in '+name+'.')
  else check(dims.length===1&&length<=65536)
  const p=start+10+size
  if(fmt==='u1')return new Uint8Array(buffer,p,length)
  const f32=fmt==='f4',little=match[1][0]==='<'
  const out=f32?new Float32Array(count):new Float64Array(count)
  for(let i=0;i<count;i++)out[i]=f32?zip.getFloat32(p+i*4,little):zip.getFloat64(p+i*8,little)
  return out
 }
 const meta=JSON.parse(decoder.decode(array('seis3d_gate_json','u1')))
 function equal(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k)&&equal(a[k],b[k]))
 }
 check(meta?.schema===expected.schema,'Choose a Seis3D gate map archive.')
 for(const field of ['shape','order','axes','scope','samplesPerTrace','vertical','gate','buffer','quantity','processing','status','sourceTrace']){
  check(equal(meta[field],expected[field]),'Reference mismatch · '+field+'. Check the original survey, processing and gate.')
 }
 for(const [name,labels] of [['inline',Y],['crossline',X]]){
  const saved=array(name,'f8',[labels.length])
  const i=saved.findIndex((value,i)=>value!==labels[i])
  check(i<0,'Reference '+name+' differs at position '+(i+1)+'.')
 }
 const status=array('status','u1',expected.shape),ids=array('source_trace','f8',expected.shape)
 const maps=['rms','peak_abs','mean_abs'].map(name=>array(name,'f4',expected.shape))
 const counts=[0,0,0]
 let changed=0,common=0
 for(let i=0;i<status.length;i++){
  const s=status[i]
  check(s<=2&&Number.isSafeInteger(ids[i])&&(s===1?ids[i]===0:ids[i]>0),'Invalid bin status or trace number.')
  counts[s]++
  for(const map of maps)check(s?Number.isNaN(map[i]):Number.isFinite(map[i])&&map[i]>=0,'Map value disagrees with bin status.')
  const active=activeGateStatus(i)
  if(active!==s)changed++
  if(!active&&!s)common++
 }
 check(equal(meta.counts,{complete:counts[0],missing:counts[1],incomplete:counts[2]}),'Reference coverage counts disagree with its mask.')
 check(common,'No complete bins in common. Comparison unavailable.')
 return {maps,status,common,changed}
}
function activeGateStatus(i){
 return G[i]<0?1:Number.isFinite(gateCache.maps[0].data[i])?0:2
}
function gateDifference(live,ref,count){
 let sum=0,squares=0,max=0,scale=0,peak=-1
 for(let i=0;i<live.length;i++){
  const a=live[i],b=ref[i],delta=a-b
  if(Number.isFinite(a))scale=Math.max(scale,a)
  if(Number.isFinite(b))scale=Math.max(scale,b)
  if(!Number.isFinite(delta))continue
  sum+=delta;squares+=delta*delta
  if(peak<0||Math.abs(delta)>max){peak=i;max=Math.abs(delta)}
 }
 return {mean:sum/count,rms:Math.sqrt(squares/count),max,peak,scale}
}
function compareGateMaps(){
 let expected
 try{expected=gateExportMeta()}catch(e){return warn(e.message)}
 const key=gateCache.exportKey??=Symbol(),v=expected.vertical
 panel('Compare gate maps',`<div id=gateReview>
  <div class=scopeLine><strong>XL ${X[0]} → ${X.at(-1)} &nbsp; IL ${Y[0]} ↓ ${Y.at(-1)}</strong>
   <span>${v.first} – ${v.last} ${v.unit} · ${escapeText(expected.quantity)}</span>
   <button id=chooseGate class=push>Choose reference NPZ…</button><input type=file id=gateFile hidden accept=".npz"></div>
  <p id=gateCheck role=status>Choose an archive saved with Export NPZ. Use the same grid labels, native sampling, processing and gate.</p>
  <div hidden id=gateResults>
   <div id=gateTriptych>${['Active','Reference','Active − reference'].map((label,i)=>`
    <figure><figcaption>${label} <b id=gateVal${i}></b></figcaption>
    <div class=gatePlot><canvas tabindex=0 aria-label="${label} map. Click or use arrow keys to select a bin."></canvas><i></i></div>
    <div class=gateBar><span></span><em></em><span></span></div></figure>`).join('')}</div>
   <div class=row><strong id=gatePoint aria-live=polite></strong><small id=gatePairStatus></small>
    <button id=gateGap class=push>Next status change</button><button id=gateLargest>Largest |Δ|</button></div>
   <div class=gateStats><table><thead><tr><th>Attribute</th><th>Mean Δ</th><th>RMS Δ</th><th>Max |Δ|</th><th>Peak IL / XL</th></tr></thead>
    <tbody id=gateDifferences></tbody></table></div>
  </div>
  <p>Comparison uses grid labels. Verify survey identity, coordinates and amplitude units separately.</p>
  <div class=actions><button onclick="closeLab()">Close</button><button id=visitGate class="primary push" disabled>Open linked bin</button></div>
 </div>`)
 const file=$('gateFile'),results=$('gateResults'),check=$('gateCheck'),visit=$('visitGate')
 const plots=[...results.querySelectorAll('canvas')],bars=results.querySelectorAll('.gateBar')
 const nx=X.length,ny=Y.length,deltaColors=['#2157ae','#f6f6f4','#bb371e'],deltaLut=ramp(deltaColors)
 let saved=null,stats=null,k=$('gateAttribute').selectedIndex,x=B,y=A,serial=0
 function current(){
  try{
   if(gateCache?.exportKey===key&&JSON.stringify(gateExportMeta())===JSON.stringify(expected))return true
  }catch{}
  saved=null;results.hidden=visit.disabled=true
  check.textContent='The active gate changed. Reopen Compare maps.'
  return false
 }
 function point(xx,yy){
  x=Math.max(0,Math.min(nx-1,xx));y=Math.max(0,Math.min(ny-1,yy))
  const i=y*nx+x,a=gateCache.maps[k].data[i],b=saved.maps[k][i]
  results.style.setProperty('--gx',100*(x+.5)/nx+'%')
  results.style.setProperty('--gy',100*(y+.5)/ny+'%')
  const values=[a,b,a-b],states=['complete','missing','incomplete']
  values.forEach((value,j)=>$('gateVal'+j).textContent=gateNumber(value))
  $('gatePairStatus').textContent='Active '+states[activeGateStatus(i)]+' · Reference '+states[saved.status[i]]
  $('gatePoint').textContent='IL '+Y[y]+' · XL '+X[x]+' · '+gateNames[k]
  visit.disabled=G[i]<0
 }
 function show(index){
  k=index
  const {max,scale}=stats[k],live=gateCache.maps[k].data,ref=saved.maps[k]
  results.querySelectorAll('tbody button').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===k)))
  plots.forEach((canvas,j)=>{
   const w=canvas.width=Math.min(nx,1200),h=canvas.height=Math.min(ny,900)
   const ctx=canvas.getContext('2d'),img=ctx.createImageData(w,h)
   for(let row=0,p=0;row<h;row++)for(let col=0;col<w;col++,p+=4){
    const i=Math.floor((row+.5)*ny/h)*nx+Math.floor((col+.5)*nx/w)
    const value=j===0?live[i]:j===1?ref[i]:live[i]-ref[i]
    const t=j===2 ? .5+.5*value/(max||1) : value/(scale||1)
    img.data.set(Number.isFinite(t)?(j===2?deltaLut:structureLut)[Math.round(1023*t)]:noStructure,p)
    img.data[p+3]=255
   }
   ctx.putImageData(img,0,0)
   const bar=bars[j]
   bar.firstElementChild.textContent=gateNumber(j===2?-max:0)
   bar.lastElementChild.textContent=gateNumber(j===2?max:scale)
   bar.children[1].style.background=(j===2?max:scale)?'linear-gradient(90deg,'+(j===2?deltaColors:structureColors).join()+')':(j===2?deltaColors[1]:structureColors[0])
  })
  $('gateLargest').disabled=max===0
  point(x,y)
 }
 function load(data){
  saved=data
  stats=gateCache.maps.map((map,i)=>gateDifference(map.data,saved.maps[i],saved.common))
  check.textContent=saved.common.toLocaleString()+' / '+G.length.toLocaleString()+' paired bins · '+saved.changed.toLocaleString()+' status differences · Statistics use complete pairs'
  $('gateDifferences').innerHTML=stats.map(({mean,rms,max,peak},i)=>`<tr>
    <td><button aria-pressed=false>${gateNames[i]}</button></td>
    <td>${gateNumber(mean)}</td><td>${gateNumber(rms)}</td><td>${gateNumber(max)}</td>
    <td>${max?Y[Math.floor(peak/nx)]+' / '+X[peak%nx]:'—'}</td></tr>`).join('')
  results.querySelectorAll('tbody button').forEach((button,i)=>button.onclick=()=>{if(current())show(i)})
  $('gateGap').disabled=!saved.changed
  results.hidden=false;show(k)
 }
 for(const canvas of plots){
  canvas.onclick=e=>{
   if(current())point(Math.floor(e.offsetX*nx/canvas.clientWidth),Math.floor(e.offsetY*ny/canvas.clientHeight))
  }
  canvas.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   if(current())point(x+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),y+(e.key==='ArrowDown')-(e.key==='ArrowUp'))
  }
 }
 $('gateGap').onclick=()=>{
  if(!current()||!saved)return
  const start=y*nx+x
  for(let n=1;n<=G.length;n++){
   const i=(start+n)%G.length
   if(activeGateStatus(i)!==saved.status[i])return point(i%nx,Math.floor(i/nx))
  }
 }
 $('gateLargest').onclick=()=>{
  if(current())point(stats[k].peak%nx,Math.floor(stats[k].peak/nx))
 }
 visit.onclick=()=>{
  if(!current()||!saved)return
  $('gateAttribute').selectedIndex=k
  closeLab();locateBin(x,y)
 }
 $('chooseGate').onclick=()=>file.click()
 file.onchange=async()=>{
  const blob=file.files[0]
  if(!blob)return
  file.value=''
  const request=++serial
  saved=stats=null;results.hidden=visit.disabled=true
  check.textContent='Checking reference…'
  try{
   if(blob.size>48*1024*1024)throw Error('Choose a stored gate archive up to 48 MiB.')
   const bytes=await blob.arrayBuffer()
   if(request!==serial||!lab.open||!file.isConnected||!current())return
   load(readGateArchive(bytes,expected))
  }catch(e){
   if(request!==serial)return
   results.hidden=visit.disabled=true
   check.textContent=e instanceof RangeError||e instanceof SyntaxError?'Invalid reference archive.':e.message
  }
 }
 lab.addEventListener('close',()=>{saved=stats=null;serial++},{once:true})
}
function gateExportPanel(){
 let meta
 try{meta=gateExportMeta()}catch(e){return warn(e.message)}
 const {vertical:v,counts,gate}=meta
 const key=gateCache.exportKey??=Symbol()
 const fmt=n=>n.toLocaleString('en-US')
 panel('Export gate maps',`<div id=gatePackage>
 <div class=scopeLine><strong>NumPy archive · NPZ</strong> Full loaded grid · Trace filters excluded</div>
 <div id=gatePreviews></div>
 <dl>
 <dt>Input</dt><dd>${processed?'Result · '+escapeText(pipeline):'Original samples'}</dd>
 <dt>Rows × columns</dt><dd>${fmt(Y.length)} IL × ${fmt(X.length)} XL · ${meta.axes}</dd>
 <dt>Grid limits</dt><dd>IL ${Y[0]} – ${Y.at(-1)} &nbsp; XL ${X[0]} – ${X.at(-1)}</dd>
 <dt>Sample gate</dt><dd>${gate.first} – ${gate.last} inclusive · Center ${Z} ± ${gateRadius}</dd>
 <dt>Native axis</dt><dd>${v.first} – ${v.last} ${v.unit} · Step ${v.step} ${v.unit}</dd>
 <dt>Bin status</dt><dd>${fmt(counts.complete)} complete · ${fmt(counts.missing)} missing · ${fmt(counts.incomplete)} incomplete</dd>
 </dl>
 <p>Includes grid labels, source trace numbers and a status mask. Gray bins contain NaN. Each preview has its own scale.</p>
 <small>For Python analysis. Excludes display gain, depth conversion, file names, world coordinates and CRS.</small>
 <div class=actions><button onclick="closeLab()">Close</button><output role=status id=gateSaved></output><button class="primary push" id=saveGateMaps>Download NPZ</button></div></div>`)
 for(const map of gateCache.maps){
  const figure=document.createElement('figure'),title=document.createElement('figcaption')
  title.textContent=map.name+' · 0 – '+gateNumber(map.max)
  const w=Math.min(360,X.length),h=Math.min(240,Y.length)
  const canvas=raster(w,h,(x,y)=>map.data[Math.floor((y+.5)*Y.length/h)*X.length+Math.floor((x+.5)*X.length/w)]/(map.max||1),true,normalizedScale)
  figure.append(canvas,title)
  $('gatePreviews').append(figure)
 }
 $('saveGateMaps').onclick=()=>{
  try{
   if(gateCache?.exportKey!==key||JSON.stringify(meta)!==JSON.stringify(gateExportMeta()))
    throw Error('The gate changed. Reopen Export gate maps.')
   const file=gateArchive(meta)
   download(file,'Seis3D-gate-'+gate.first+'-'+gate.last+'.npz')
   $('gateSaved').textContent='Prepared '+fmt(file.size)+' bytes'
  }catch(e){warn(e.message)}
 }
}
function traceMap(){
 const xy=worldTransform(D),m=lineMapping()
 const rows=['Output row,Source trace,Inline,Crossline,First sample,Last sample,Source'+(xy?',World X,World Y':'')+(gatherSelection?',Selection filter':'')+
  (m?',Line byte,Line ID,Position byte,CDP or trace':'')+
  (m||receiverSelection?',Coordinate scalar,Coordinate units,Scaled source X,Scaled source Y,Scaled receiver X,Scaled receiver Y':'')+
  (receiverSelection?',Signed offset':'')]
 pool.forEach((j,i)=>rows.push([i+1,sourceId(j),val(j,20),val(j,21),num('begin'),num('end'),csvText(D.name),...(xy?xy(val(j,20),val(j,21)):[]),...(gatherSelection?[csvText(gatherSelection)]:[]),
  ...(m?[m.line??'',m.line?raw(j,m.line):'',m.position,raw(j,m.position)]:[]),
  ...(m||receiverSelection?[raw(j,71,2),raw(j,89,2),val(j,11),val(j,12),val(j,13),val(j,14)]:[]),...(receiverSelection?[val(j,5)]:[])].join(',')))
 download(new Blob([rows.join('\n')],{type:'text/csv'}),'trace-map.csv')
}
function exportPanel(){
 panel('Export & cache',`<div class=scopeLine><strong>${pool.length.toLocaleString('en-US')} traces</strong> Selection order · ${processed?escapeText(pipeline):'Original amplitudes'}</div>
 <h3>Sample range</h3><div class=fields>${input('begin','First sample',0,1)}${input('end','Last sample',D.n-1,1)}${input('exportDt','Interval (µs)',Number((D.dt*1000).toPrecision(12)),'any')}</div>
 <p>Indices start at zero and include both endpoints.</p>
 <h3>Trace data</h3>
 <div class=row><button onclick="exportData('sgy')">SEG-Y IEEE</button><button onclick="exportData('ibm')">SEG-Y IBM</button><button onclick="exportData('npy')">NumPy</button><button onclick="csv()">Header CSV</button><button onclick="traceMap()">Trace map</button></div>
 <small>Rectangular ordered 3D selections retain cube shape in NumPy. Other selections use trace and sample axes. Download the trace map for source IDs.</small>
 <section><h3>NumPy with survey axes</h3>
 <p>Save a regular line or grid in loaded order. The pair uses the survey sampling and selected sample bounds. Extract the ZIP and open both files together. Acquisition headers and world coordinates are excluded.</p>
 <button class=primary id=savePair onclick="exportData('pair')">Download NPY + axes (.zip)</button> <output id=pairDetails aria-live=polite></output></section>
 <h3>Locations and portable cache</h3><div class=row><button onclick="geo()">GeoJSON points</button><button onclick="portable()">Save .s3dc</button></div>
 <p>SEG-Y writes a new rev 1 file with standard 240-byte trace headers, ${D.shape||!D.little?"big":"little"}-endian byte order and a regenerated text header. Extended metadata is excluded. ${D.su?'SU bytes 181–240 are omitted except for explicitly mapped grid values.':''} Verify output before use.</p>
 <p>Portable cache includes the loaded window, current headers and original amplitudes, independent of selection. Use Open file to restore.</p>`)
}
function ibm(x){
 if(!x||!Number.isFinite(x))return 0
 let v=Math.abs(x),e=Math.floor(Math.log2(v)/4)+65,m=Math.round(v*16**(70-e))
 if(m>=16777216){m=1048576;e++}
 return ((x<0?0x80000000:0)|(e<<24)|m)>>>0
}
async function exportData(type){
 try{
  let start=num('begin'),end=num('end'),n=end-start+1,dt=num('exportDt'),little=!D.shape&&!!D.little,segy=type==='sgy'||type==='ibm',format=type=='ibm'?1:5
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>=D.n||n<1)throw Error('Check sample bounds')
  if(type==='pair'){
   $('pairDetails').textContent=''
   if(!$('begin').value||!$('end').value)throw Error('Enter both sample bounds.')
  }
  const axes=type==='pair'?exportAxes(start,n):null
  if(segy&&D.depthStep)throw Error('Depth samples cannot be exported with a time interval')
  if(segy&&(D.variable||timingIssue||!Number.isInteger(dt)||dt<1||dt>65535||n>65535))throw Error('Requires uniform timing, valid interval and at most 65535 samples')
  if(segy&&D.dt&&Math.abs(dt-D.dt*1000)>1e-6)throw Error('SEG-Y rev 1 needs the exact source interval in whole microseconds. Resample first.')
  if(segy&&(D.shape||D.mapping))for(const j of pool)for(const axis of [20,21]){
   const bin=val(j,axis)
   if(!Number.isInteger(bin)||bin<-2147483648||bin>2147483647)throw Error('SEG-Y requires integer bins in Int32 range. Fractional annotations would be lost.')
  }
  let delay=originTime+dt*start/1000
  // The SEG-Y time scalar also governs mute and static words. Keep it per trace.
  function delayWord(j){
   const scale=D.shape||D.su||!D.rev?1:scalar(raw(j,215,2))
   const value=delay/scale,word=Math.round(value)
   if(!Number.isFinite(value)||Math.abs(value-word)>1e-7||word< -32768||word>32767)
    throw Error('Start time cannot be represented with the time scalar on source trace '+sourceId(j)+'. Choose different sample bounds.')
   return word
  }
  let stride=(segy?240:0)+4*n,parts=[]
  if(segy){
   let h=new DataView(new ArrayBuffer(3600))
   let cards=['SEIS3D SUBSET • REV 1'.replace('•','-'),'TRACE COUNT '+pool.length+'    INTERVAL US '+dt,'SOURCE SAMPLE RANGE '+start+' THROUGH '+end,'SAMPLE FORMAT '+format]
   if(processed)cards.push('OUTPUT '+pipeline.replace(/°/g,'deg').replace(/[^ -~]/g,'-').slice(0,69))
   if(gatherSelection)cards.push(...('SOURCE FILTER '+gatherSelection).match(/.{1,76}/g))
   for(let i=1;i<=40;i++)new Uint8Array(h.buffer).set(new TextEncoder().encode(('C'+String(i).padStart(2,'0')+' '+(cards[i-1]||(i==40?'END TEXTUAL HEADER':''))).padEnd(80)),80*(i-1))
   for(let [p,v] of [[3216,dt],[3218,dt],[3220,n],[3222,n],[3224,format],[3228,volume?4:0],[3254,D.bin?new DataView(D.bin).getUint16(54,little):0],[3500,256],[3502,1]])h.setUint16(p,v,little)
   parts.push(h.buffer)
  }else parts.push(npHeader(axes?.shape??exportShape(n)))
  let block=Math.max(1,Math.floor(4194304/stride))
  for(let k=0;k<pool.length;k+=block){
   let count=Math.min(block,pool.length-k),d=new DataView(new ArrayBuffer(count*stride))
   for(let r=0;r<count;r++){
    let j=pool[k+r],p=r*stride
    if(segy){
     if(!D.shape){
      const size=D.su?180:240
      new Uint8Array(d.buffer,p,size).set(D.headers.subarray(j*240,j*240+size))
     }
     else {d.setInt32(p+188,val(j,20),little);d.setInt32(p+192,val(j,21),little)}
     if(D.mapping){d.setInt32(p+188,val(j,20),little);d.setInt32(p+192,val(j,21),little)}
     d.setInt32(p+4,k+r+1,little);d.setInt16(p+108,delayWord(j),little);if(D.shape||D.su||!D.rev)d.setInt16(p+214,1,little);d.setUint16(p+114,n,little);d.setUint16(p+116,dt,little);p+=240
    }
    for(let z=start;z<=end;z++,p+=4){
     let v=amp(j,z);if(segy&&!Number.isFinite(v))throw Error('Invalid sample in SEG-Y selection')
     if(type=='ibm')d.setUint32(p,ibm(v),little);else d.setFloat32(p,v,segy?little:true)
    }
   }
   parts.push(d.buffer)
  }
  if(axes){
   download(numpyPair(parts,axes),'Seis3D-survey.zip')
   $('warning').textContent=''
   $('pairDetails').textContent=axes.shape.join(' × ')+' · IL '+axes.inline.join(' / ')+' · XL '+axes.crossline.join(' / ')+
    ' · Start '+axes.vertical[0]+' '+axes.vertical[2]+' · Step '+axes.vertical[1]+' '+axes.vertical[2]
   return
  }
  let blob=new Blob(parts)
  if(segy){
   let first=new DataView(await blob.slice(3600,3600+stride).arrayBuffer())
   if(blob.size!=3600+pool.length*stride||first.getUint16(114,little)!=n)throw Error('Export validation failed')
  }
  download(blob,'Seis3D-'+type+(segy?'.sgy':'.npy'))
 }catch(e){warn(e.message)}
}
function geo(){
 if(D.shape||![1,2,3].includes(coords))return warn('Choose source, receiver or CDP XY in Map and verify geographic degree units first')
 let features=[]
 for(let j of pool){
  let x=val(j,[0,11,13,18][coords]),y=val(j,[0,12,14,19][coords]),units=raw(j,89,2)
  if(units==2){x/=3600;y/=3600}
  if(![2,3].includes(units)||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90) return warn('Requires geographic coordinates in arc seconds or decimal degrees. Projected XY can be exported in CSV.')
  features.push({type:'Feature',geometry:{type:'Point',coordinates:[x,y]},properties:{trace:metric(j,-1),[field<0?'Trace':fields[field][0]]:metric(j,field)}})
 }
 download(new Blob([JSON.stringify({type:'FeatureCollection',features})]),'map.geojson')
}
async function portable(){
 let {source,bin,headers,values,...info}=D
 let meta=new TextEncoder().encode(JSON.stringify({...info,binary:!!bin})),head=new DataView(new ArrayBuffer(12))
 head.setUint32(0,0x53334443);head.setUint32(4,1);head.setUint32(8,meta.length)
 let blob=new Blob([head.buffer,meta,...bin?[bin]:[],headers,values])
 let hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
 download(new Blob([blob,hash]),'Seis3D.s3dc')
}
async function restoreFile(f){
 try{
  if(f.size>235000000||f.size<44)throw Error('Invalid cache length')
  let b=await f.slice(0,-32).arrayBuffer(),view=new DataView(b),end=12+view.getUint32(8)
  if(view.getUint32(0)!=0x53334443||view.getUint32(4)!=1||end>b.byteLength)throw Error('Unsupported cache')
  let hash=new Uint8Array(await crypto.subtle.digest('SHA-256',b)),stored=new Uint8Array(await f.slice(-32).arrayBuffer())
  if(hash.some((v,i)=>v!==stored[i]))throw Error('Cache checksum failed')
  let d=JSON.parse(new TextDecoder().decode(b.slice(12,end)))
  if(!Number.isInteger(d.n)||!Number.isInteger(d.count)||d.n<=0||d.count<=0||d.count>300000||!Number.isFinite(d.dt)||d.dt<0||typeof d.name!='string'||typeof d.text!='string'||d.shape&&(!Array.isArray(d.shape)||![2,3].includes(d.shape.length)||!d.shape.every(v=>Number.isSafeInteger(v)&&v>0))||!/^(1|2|3|5|6|8|10|11|16|[fiu][1248])$/.test(d.fmt))throw Error('Invalid cache metadata')
  if(d.absentSamples!==undefined&&(!Array.isArray(d.absentSamples)||d.absentSamples.length!==d.count||d.absentSamples.some(v=>!Number.isSafeInteger(v)||v<0||v>d.n)))throw Error('Invalid coverage metadata')
  d.bin=d.binary?b.slice(end,end+=400):null
  let len=d.shape?0:240*d.count
  if(end+len+4*d.count*d.n!==b.byteLength)throw Error('Inconsistent cache')
  d.headers=new Uint8Array(b.slice(end,end+=len));d.values=new Float32Array(b.slice(end));d.source=null;d.preview=false
  for(let k of ['offset','total','capacity','rev'])if(d[k]!=null&&!Number.isFinite(d[k]))throw Error('Invalid metadata')
  validateMetadata(d);fileIndex=null;loadData(d)
 }catch(e){failLoad(e.message)}
}
// Linked views share survey indices with section, table and trace navigation.
function slicePosition(z){
 return D.depthStep||D.dt?verticalTitle()+' '+verticalValue(z):zlabel()+' '+z
}
function sampleQuantity(){
 if(!processed)return 'Raw amplitude'
 if(/^(Hilbert|Envelope|Instantaneous|RMS AGC|2D line semblance|[23]D discontinuity)/.test(pipeline))return pipeline.split(' · ')[0]
 if(/^(Inline|Crossline) slope/.test(pipeline))return pipeline.split(' · ')[0]
 if(pipeline.startsWith('3D semblance · '))return '3D semblance'
 if(pipeline.startsWith('Window RMS · '))return 'Window RMS'
 return pipeline.startsWith('Phase ° · ')?'Spectral phase (°)':'Processed amplitude'
}
function sliceAmplitude(id,z){
 const v=amp(id,z)
 return Number.isFinite(v)?+v.toPrecision(7):'n/a'
}
function describeSample(x,y,z){
 const id=at(x,y)
 return 'IL '+Y[y]+' · XL '+X[x]+' · '+slicePosition(z)+
  (D.depthStep||D.dt?' · Sample '+z:'')+
  (id<0?' · Missing bin':' · Source trace '+sourceId(id)+' · '+sampleQuantity()+' '+sliceAmplitude(id,z))
}
function syncSliceCursor(){
 const j=at(B,A)
 for(const k of [2,5])$('tabs').children[k].disabled=j<0
 if(j>=0)trace=j
 const readout=$('linkedReadout')
 const qc=processed&&j>=0?semblanceResults.get(processed):null
 const summary=describeSample(B,A,Z)+(qc?' · '+pipeline:'')
 if(readout.dataset.summary!==summary){
  readout.dataset.summary=summary
  const position=document.createElement('span')
  position.textContent=slicePosition(Z)+(D.depthStep||D.dt?' · Sample '+Z:'')
  readout.replaceChildren(position)
  function row(label,value){
   const line=document.createElement('span'),number=document.createElement('b')
   const key=document.createElement('span')
   key.textContent=label;number.textContent=value
   line.append(key,' ',number);readout.append(line)
  }
  if(j<0)row('Missing bin','—')
  else{
   row('Source trace',sourceId(j))
   const method=resultMethods.get(processed)
   if(method?.unit==='samples/bin'){
    row('Slope (samples/bin)',sliceAmplitude(j,Z))
    const {step,unit}=method.scope.vertical
    if(slopeVertical(method,1)&&Number.isFinite(amp(j,Z)))row('Shift ('+unit+'/bin)',+(amp(j,Z)*step).toPrecision(6))
   }else row(sampleQuantity(),sliceAmplitude(j,Z))
  }
  const outside=slopeMargins.get(processed)
  if(outside&&j>=0&&(A===0||A===Y.length-1)){
   const line=Y[A]+(A===0?-1:1)*(Y[1]-Y[0])
   if(outside.includes(line))row('Adjacent inline',line)
   else row('QC','Survey edge')
  }
  if(qc){
   // Inspect only the selected gate, without allocating another volume.
   const offsets=semblanceBins(G,X.length,A*X.length+B,D.n,qc.margin,qc.line)
   const start=Math.max(0,Z-qc.radius),end=Math.min(D.n,Z+qc.radius+1)
   let complete=0
   for(let z=start;z<end;z++){
    if(offsets.every(base=>Number.isFinite(base<D.values.length?D.values[base+z]:qc.margin.samples[base-D.values.length+z])))complete++
   }
   const required=Math.max(1,Math.ceil((end-start)*qc.minValid/100))
   row(qc.margin?'Aperture bins':'Loaded bins',offsets.length+(qc.line?' / 3':' / 9'))
   if(qc.margin)row('Outside group',offsets.filter(base=>base>=D.values.length).length)
   if(!qc.line&&D.inlineCount&&(A===0||A===Y.length-1)){
    const plan=inlineMargins(D)
    if(plan){
     const adjacent=adjoiningRow(plan,A===0)
     if(adjacent===undefined)row('Boundary','Survey edge')
     else row(qc.margin?'Adjacent inline':'Excluded inline',marginLabel(adjacent))
    }
   }
   row('Minimum bins',qc.minBins)
   row('Complete',complete+' / '+(end-start))
   row('Required',required+(required===1?' sample':' samples'))
   if(offsets.length<qc.minBins)row('QC','Below minimum')
   else if(!Number.isFinite(D.values[j*D.n+Z]))row('QC','Missing center')
   else if(complete<required)row('QC','Sample gaps')
   else if(!Number.isFinite(amp(j,Z)))row('QC','Zero energy')
  }
 }
 return j
}
// Invert the same affine basis used to draw a face. Skip edge-on faces.
function facePicker(o,r,s,u,v,f){
 const ax=r[0]-o[0],ay=r[1]-o[1],bx=s[0]-o[0],by=s[1]-o[1]
 const det=ax*by-ay*bx
 return (px,py,x,y,width,height)=>{
  if(Math.abs(det)<1e-6)return null
  px-=o[0];py-=o[1]
  const a=(px*by-py*bx)/det,b=(py*ax-px*ay)/det
  if(a<x||a>=x+width||b<y||b>=y+height)return null
  const p=f.slice()
  p[u]=a;p[v]=b
  return p.map((value,k)=>Math.floor(value*[X.length,Y.length,D.n][k]))
 }
}
function sceneCursor(parts,center){
 syncSliceCursor()
 const [x,y]=center
 c.save()
 c.strokeStyle='#101924';c.lineWidth=5;c.beginPath();c.arc(x,y,7,0,2*Math.PI);c.stroke()
 c.strokeStyle=isReview()?reviewInkColor():'#ffb446';c.lineWidth=2;c.stroke();c.restore()
 probe=(px,py,click)=>{
  // Last drawn wins. A transparent gap can reveal another plane.
  let hit=null
  for(let k=parts.length-1;k>=0;k--){
   const point=parts[k].pick(px,py)
   if(!point)continue
   hit??=point
   if(Number.isFinite(amp(at(point[0],point[1]),point[2]))){hit=point;break}
  }
  if(!hit)return ''
  const [xx,yy,z]=hit
  if(click==='inspect')return {j:at(xx,yy),z}
  if(click){B=xx;A=yy;Z=z;switchTab(0,true)}
  return describeSample(xx,yy,z)
 }
}
function linked(){
 const scale=attributeScale(),{min,max}=scale
 const fixed=!$('structureKey').hidden
 const nx=X.length,ny=Y.length,n=D.n,w=W/2-60,h=L/2-65,j=syncSliceCursor()
 if(w<80||h<40){label('Enlarge viewport for linked slices',10,30);return}
 const surface=mapGate&&!D.variable&&!timingIssue&&!D.preview?gateSurface():null
 const cursor=theme[7]?'#b34a00':'#ffc35c'
 function title(k,text,detail){
  const x=k%2*W/2,y=Math.floor(k/2)*L/2
  c.fillStyle=theme[2];c.fillRect(x,y,W/2,30)
  c.fillStyle=theme[6];c.fillRect(x+9,y+8,3,14)
  c.font='600 13px '+uiFonts[uiState.font];c.textAlign='left';c.fillStyle=theme[4]
  c.fillText(text,x+20,y+20,k===2&&surface?Math.max(50,w-94):w+18)
  if(c.measureText(text).width+detail.length*7.4<w+15)label(detail,x+W/2-12,y+20,undefined,'right')
 }
 function ticks(a,b,size,len,vertical,format){
  const steps=Math.min(len-1,Math.max(1,Math.floor(size/(vertical?59:90))))
  for(let k=0;k<=steps;k++){
   const i=steps?Math.round(k*(len-1)/steps):0,p=size*(i+.5)/len
   if(vertical){
    c.fillStyle=theme[5];c.font='10px monospace';c.textAlign='right'
    c.fillText(format(i),a-5,b+p+3,30)
    line([a-3,b+p],[a,b+p],theme[5])
   }else{
    label(format(i),a+p,b+h+16,undefined,'center')
    line([a+p,b+h],[a+p,b+h+4],theme[5])
   }
  }
 }
 const tiles=[
  ['Inline '+Y[A],nx,n,(x,z)=>amp(at(x,A),z),(x,z)=>[x,A,z],B,Z],
  ['Crossline '+X[B],ny,n,(y,z)=>amp(at(B,y),z),(y,z)=>[B,y,z],A,Z],
  [surface?(w<240?surface.name:surface.name+' · '+gateText(surface.a,surface.b)):
   (mapGate?'Sample slice · ':'')+slicePosition(Z),nx,ny,
   (x,y)=>surface?surface.data[y*nx+x]/(surface.max||1):amp(at(x,y),Z),(x,y)=>[x,y,Z],B,A]
 ]
 tiles.forEach(([name,u,v,get,loc,i,t],k)=>{
  const a=36+k%2*W/2,b=40+Math.floor(k/2)*L/2,mapped=k===2&&surface
  title(k,name,mapped?'':k===2?'XL / IL':(k?'IL':'XL')+' / '+verticalTitle())
  if(mapped){
   const end=a+w+10,span=Math.min(68,w*.16)
   for(let p=0;p<span;p++){
    c.fillStyle='rgb('+structureLut[Math.round(p*1023/span)]+')';c.fillRect(end-span-60+p,b-28,1,7)
   }
   label('0',end-span-65,b-20,undefined,'right')
   label(+surface.max.toPrecision(3),end,b-20,undefined,'right')
   if(w<200){c.fillStyle=theme[2];c.fillRect(a+33,b-40,w-10,30);label('0–'+(+surface.max.toPrecision(3)),end,b-20,undefined,'right')}
  }
  c.imageSmoothingEnabled=!(fixed||mapped)
  c.drawImage(raster(u,v,get,!!mapped||fixed,mapped?normalizedScale:attributeScale()),a,b,w,h)
  ticks(a,b,w,u,false,k===1?i=>Y[i]:i=>X[i])
  ticks(a,b,h,v,true,k===2?i=>Y[i]:verticalValue)
  let x=a+w*(i+.5)/u,y=b+h*(t+.5)/v
  c.save()
  c.strokeStyle='#07121e99';c.lineWidth=2.5;c.beginPath();c.moveTo(x,b);c.lineTo(x,b+h);c.moveTo(a,y);c.lineTo(a+w,y);c.stroke()
  c.lineWidth=1;c.strokeStyle='#ffca62';c.stroke()
  c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.stroke();c.restore()
 })
 const x=W/2+36,y=L/2+40,sampleX=k=>x+(k+.5)*w/n
 title(3,j<0?'Missing bin':'Trace '+sourceId(j),j<0?'':sampleQuantity()+' '+sliceAmplitude(j,Z))
 if(j>=0){
  const [lo,hi]=gateBounds()
  c.fillStyle=mix(theme[1],theme[6],.14)
  c.fillRect(x+w*lo/n,y,w*(hi-lo+1)/n,h)
  for(let i=0;i<=4;i++){
   const level=y+h*i/4
   line([x,level],[x+w,level],i===2?gridInk:halo)
   if(i%2===0){
    c.fillStyle=theme[5];c.font='10px monospace';c.textAlign='right'
    c.fillText(fixed?+((max-(max-min)*i/4).toPrecision(4)):+((1-i/2)*limit*($('flip').checked?-1:1)).toPrecision(3),x-4,level+3,30)
   }
   line([x+w*i/4,y],[x+w*i/4,y+h],halo)
  }
  ticks(x,y,w,n,false,verticalValue)
  c.strokeStyle=theme[6];c.beginPath()
  let connected=false
  for(let k=0;k<n;k++){
   const v=amp(j,k)
   if(!Number.isFinite(v)){connected=false;continue}
   if(fixed&&scale===phaseScale&&k&&Math.abs(v-amp(j,k-1))>180)connected=false
   const q=fixed?Math.max(-1,Math.min(1,2*(v-min)/(max-min)-1)):Math.max(-1,Math.min(1,v/limit))*($('flip').checked?-1:1)
   c[connected?'lineTo':'moveTo'](sampleX(k),y+h*(1-q)/2)
   connected=true
  }
  c.stroke();line([sampleX(Z),y],[sampleX(Z),y+h],cursor)
 }else label('Choose a populated cell',x,y+25)
 line([W/2,0],[W/2,L],gridInk);line([0,L/2],[W,L/2],gridInk)
 probe=(x,y,click)=>{
  const k=+(x>=W/2)+2*(y>=L/2),fx=(x%(W/2)-36)/w,fy=(y%(L/2)-40)/h
  if(fx<0||fy<0||fx>=1||fy>=1||k===3&&j<0)return ''
  const tile=tiles[k]
  const [xx,yy,z]=tile?tile[4](Math.floor(fx*tile[1]),Math.floor(fy*tile[2])):[B,A,Math.floor(fx*n)]
  if(click==='inspect')return {j:at(xx,yy),z}
  if(click){B=xx;A=yy;Z=z;switchTab(0)}
  if(k===2&&surface)return 'IL '+Y[yy]+' · XL '+X[xx]+' · '+surface.name+' '+gateNumber(surface.data[yy*nx+xx])+' · '+gateText(surface.a,surface.b)
  return describeSample(xx,yy,z)
 }
}
let gpu=null
function volumeGPU(){
 try{
  if(!gpu)gpu=initGL()
  let {gl,canvas,program}=gpu
  let nx=X.length,ny=Y.length,n=D.n
  if(nx*ny*n>48000000||Math.max(nx,ny,n)>gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))throw Error('Volume exceeds GPU texture limit. Choose intersecting slices.')
  canvas.width=Math.min(1280,Math.round(W));canvas.height=Math.min(900,Math.round(L))
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.activeTexture(gl.TEXTURE0)
  if(gpu.source!==(processed||D.values)||gpu.mask!==overlayData||gpu.clip!==clip){
   let bytes=new Uint8Array(nx*ny*n*2)
   G.forEach((j,k)=>{if(j<0)return
    for(let z=0;z<n;z++){
     let p=(k*n+z)*2,v=amp(j,z)
     bytes[p]=Number.isFinite(v)?Math.max(1,Math.min(255,128+Math.round(100*v/clip))):0
     bytes[p+1]=Math.min(255,Math.max(0,Math.round((overlayData?.[j*n+z]||0)*255)))
    }
   })
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
   gl.texImage3D(gl.TEXTURE_3D,0,gl.RG8,n,nx,ny,0,gl.RG,gl.UNSIGNED_BYTE,bytes)
   if(gl.getError())throw Error('GPU allocation failed')
   gpu.source=processed||D.values;gpu.mask=overlayData;gpu.clip=clip
  }
  let uniform=k=>gl.getUniformLocation(program,k)
  gl.activeTexture(gl.TEXTURE1)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1024,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array(lut.flat()))
  gl.uniform1i(uniform('pal'),1);gl.uniform3f(uniform('backdrop'),...rgb(theme[1]).map(v=>v/255))
  gl.uniform4f(uniform('camera'),yaw,pitch,zoom,V)
  gl.uniform4f(uniform('screen'),W/L,dx/L,dy/L,clip/limit)
  gl.uniform4f(uniform('cut'),num('iso')/100,num('density')/100,overlayData?threshold:2,opacity)
  gl.uniform3f(uniform('sides'),num('clipX')/100,num('clipY')/100,num('clipZ')/100)
  gl.drawArrays(gl.TRIANGLES,0,3);c.drawImage(canvas,0,0,W,L)
  label('GPU volume • amplitude preview • drag to orbit',18,25,'#52e2cc')
 }catch(e){label(e.message,15,45,'#ffbf85');say(e.message)}
}
function initGL(){
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{preserveDrawingBuffer:true})
 if(!gl)throw Error('WebGL2 unavailable • use intersecting slices')
 const program=gl.createProgram()
 function shader(type,source){
  let sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
  gl.attachShader(program,sh)
 }
 shader(gl.VERTEX_SHADER,`#version 300 es
 out vec2 uv;
 void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);uv=p*.5;gl_Position=vec4(p,0.,1.);}`)
 shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 precision highp sampler3D;
 in vec2 uv;out vec4 pixel;
 uniform sampler3D samples3;
 uniform sampler2D pal;
 uniform vec4 camera,screen,cut;
 uniform vec3 sides,backdrop;
 void main(){
 float a=camera.x,b=camera.y;
 vec3 right=vec3(cos(a),-sin(a),0.),down=vec3(sin(a)*sin(b),cos(a)*sin(b),cos(b));
 vec3 dir=cross(right,down);
 vec2 xy=vec2(uv.x*screen.x-screen.y,-uv.y-screen.z)*1.65/camera.z;
 vec3 dims=vec3(1.,.83,.77*camera.w);
 vec3 p=(right*xy.x+down*xy.y)/dims+.5;
 dir/=dims;
 vec3 inv=1./(dir+vec3(.000001)),q=-p*inv,r=(sides-p)*inv;
 vec3 low=min(q,r),high=max(q,r);
 float t=max(max(low.x,low.y),low.z),farT=min(min(high.x,high.y),high.z);
 vec4 result=vec4(0.);
 if(farT>t)for(int i=0;i<192;i++){
  vec3 pos=p+dir*mix(t,farT,(float(i)+.5)/192.);
  vec2 data=texture(samples3,pos.zxy).rg;
  if(data.r<.003)continue;
  float v=(data.r*255.-128.)*.01*screen.w;
  vec3 rgb=texture(pal,vec2(clamp(.5+.5*v,0.,1.),.5)).rgb;
  float alpha=smoothstep(cut.x,cut.x+.2,abs(v))*cut.y;
  if(data.g>=cut.z){rgb=mix(rgb,vec3(1.,.76,.01),cut.w);alpha=max(alpha,cut.w*.18);}
  result+=vec4(rgb,1.)*alpha*(1.-result.a);
  if(result.a>.99)break;
 }
 pixel=vec4(result.rgb+backdrop*(1.-result.a),1.);
 }`)
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 for(let [k,target] of [gl.TEXTURE_3D,gl.TEXTURE_2D].entries()){
  gl.activeTexture(gl.TEXTURE0+k);gl.bindTexture(target,gl.createTexture())
  for(let a of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(target,a,gl.LINEAR)
  for(let a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,a,gl.CLAMP_TO_EDGE)
 }
 return {canvas,gl,program}
}
let shotTimer
function playShots(){
 if(shotTimer){clearInterval(shotTimer);shotTimer=null;return switchTab(1)}
 $('runShots').textContent='Pause'
 const source=D
 shotTimer=setInterval(()=>{
  if(source!==D||tab!=1||sectionType!=2||lab.open||!$('runShots')){
   clearInterval(shotTimer);shotTimer=null;return
  }
  moveAxis('S',(S+1)%shots.length)
 },700)
}
function gatherPanel(){
 if(D.shape||timingIssue||!D.dt||D.variable)return say('Gather processing requires consistent SEG-Y / SU timing')
 panel('Gather processing',`<p>Preview one shot with header offsets in distance units. Use velocity in the same units per second. Each operation starts from original samples. Out-of-range samples are muted.</p>
 <label class=singleField>Operation ${choice('move',['Linear moveout','Normal moveout','Early linear mute','F–K fan pass','Linear Radon preview'])}</label>
 <h3>Gather parameters</h3><div class=fields>${input('vel','Velocity',1500)} ${input('intercept','Intercept ms',0)} ${input('space','Spacing',12.5)}</div>
 <p>F–K passes apparent speeds at or above the velocity cutoff. Requires evenly spaced traces in displayed order. Radon uses signed offset and 101 trial slopes between ±1/velocity.</p>
 <div id=radon></div><div class=actions><button onclick="clearProcess()">Restore</button><button class=primary onclick="gatherProcess()">Calculate</button></div>`)
}
function gatherProcess(){
 const ids=gather(),vel=num('vel'),t0=num('intercept'),dx=num('space'),kind=num('move'),n=D.n,dt=D.dt
 if(vel<=0||dx<=0||!ids.length||ids.length*n>4000000)return warn('Check positive velocity, spacing and gather size (4M samples max)')
 function interp(j,z){if(z<0||z>n-1)return 0;let a=Math.floor(z),p=j*n+a;return D.values[p]+(z-a)*((a+1<n?D.values[p+1]:D.values[p])-D.values[p])}
 if(kind==4){
  const width=101,height=Math.min(600,n),data=new Float32Array(width*height)
  for(let x=0;x<width;x++)for(let y=0;y<height;y++){
   let sum=0
   for(let j of ids)sum+=interp(j,y*n/height+(t0+val(j,5)*(x/50-1)*1000/vel)/dt)
   data[y*width+x]=sum/ids.length
  }
  let im=raster(width,height,(x,y)=>data[y*width+x]);$('radon').innerHTML='<p>Slowness −'+(1000/vel).toFixed(3)+' to +'+(1000/vel).toFixed(3)+' ms/unit · intercept time down</p>';im.style.height='300px';$('radon').append(im);return
 }
 let out=D.values.slice()
 if(kind==3){
  let N=2**Math.ceil(Math.log2(n)),M=2**Math.ceil(Math.log2(ids.length))
  if(M*N>4194304)return warn('F–K padding exceeds 4 million cells')
  let a=[],b=[]
  for(let x=0;x<M;x++){
   let r=new Float64Array(N),i=new Float64Array(N)
   if(x<ids.length)r.set(D.values.subarray(ids[x]*n,(ids[x]+1)*n))
   fft(r,i);a.push(r);b.push(i)
  }
  const r=new Float64Array(M),i=new Float64Array(M)
  for(let z=0;z<N;z++){
   let f=Math.min(z,N-z)*1000/(dt*N)
   for(let x=0;x<M;x++){r[x]=a[x][z];i[x]=b[x][z]}
   fft(r,i)
   for(let x=0;x<M;x++)if(f<vel*Math.min(x,M-x)/(dx*M))r[x]=i[x]=0
   fft(r,i,true)
   for(let x=0;x<M;x++){a[x][z]=r[x];b[x][z]=i[x]}
  }
  ids.forEach((j,x)=>{fft(a[x],b[x],true);out.set(a[x].subarray(0,n),j*n)})
 }else for(let j of ids){
  let move=Math.abs(val(j,5))*1000/vel
  for(let k=0;k<n;k++){
   let t=originTime+k*dt
   out[j*n+k]=kind==2?(t<t0+move?0:D.values[j*n+k]):interp(j,((kind==1?Math.hypot(t,move):t+move)+t0-originTime)/dt)
  }
 }
 if(!backup)originalClip=clip
 stopProcessor();spatialResult=false
 processed=backup=out;newClip=clip=percentClip(out,99);pipeline=processLabel=shotCaption()+' processed';summary();closeLab();paint()
}
// The coordinate scalar is common to both stations. Subtract the integer
// words before scaling to avoid cancellation at large coordinate origins.
function acquisitionVector(j,read=raw,demo=D.demo){
 const sx=read(j,73),sy=read(j,77),gx=read(j,81),gy=read(j,85)
 if((!sx&&!sy)||(!gx&&!gy))return {issue:'Missing XY'}
 if(!demo&&read(j,89,2)!==1)return {issue:'Nonlinear or unset units'}
 const x=gx-sx,y=gy-sy
 if(!x&&!y)return {issue:'Coincident stations',distance:0}
 const angle=Math.atan2(x,y)*180/Math.PI,s=read(j,71,2),length=Math.hypot(x,y)
 return {az:angle<0?angle+360:angle,distance:s<0?length/-s:length*(s||1)}
}
function sectorPanel(){
 const unit=(D.bin&&['','m','ft'][new DataView(D.bin).getUint16(54,D.little)])||'file units (unverified)'
 const prior=gatherSelection
 panel('Offset and azimuth QC',`<div id=sectorControls>
 <p>${pool.length.toLocaleString()} selected records · ${D.region?'Extract':isWindow()?'Loaded window':'Loaded data'} · ${unit}</p>
 <div class=row><label>Offset ${choice('offsetBasis',['Absolute header · byte 37','Horizontal XY distance'],0)}</label>
 ${input('offsetMin','From',0)}${input('offsetMax','Below','')}</div>
 <div class=row>${input('azStart','Azimuth from °',0)}${input('azEnd','To °',360)}</div>
 <div class=row>${input('sectorWord','Line byte (optional)',shotLineByte()||lineMapping()?.line||'',1)}
 ${input('sectorLine','Line ID (optional)','',1)}<button class=primary id=sectorRun>Measure</button></div>
 <p><small>Clockwise from grid +Y, source to receiver. Start included, end excluded. Use 315 to 45 across north. Blank upper offset has no limit. Leave line ID blank for all lines. Verify projection and length units.</small></p>
 </div><div id=sectorResult></div>`)
 const result=$('sectorResult')
 function clear(){result.replaceChildren();warn('')}
 $('sectorControls').oninput=clear
 $('sectorRun').onclick=()=>{
  clear()
  const lo=num('offsetMin'),hi=$('offsetMax').value===''?Infinity:num('offsetMax')
  const a=num('azStart'),b=num('azEnd'),basis=num('offsetBasis'),word=num('sectorWord')
  const id=$('sectorLine').value===''?null:num('sectorLine')
  if([...$('sectorControls').querySelectorAll('input')].some(el=>!el.validity.valid)||
     ['offsetMin','azStart','azEnd'].some(k=>!$(k).value)||lo<0||hi<=lo||a<0||a>=360||b<0||b>360||a===b)
   return warn('Choose increasing nonnegative offsets and distinct angles from 0 to 360. Start below 360.')
  if(id!==null&&(!Number.isInteger(id)||id< -2147483648||id>2147483647||
    !Number.isInteger(word)||word<1||word>237||(word<=40&&word+3>=37)||(word<=90&&word+3>=71)))
   return warn('Enter a signed 32-bit line ID and a four-byte word at 1–237 outside offset, scalar and XY headers.')
  const label=(basis?'XY distance':'Abs offset')+' ['+lo+', '+(hi===Infinity?'open':hi)+') '+unit+
   ' / Grid azimuth ['+a+', '+b+') deg'+(id===null?'':' / Line byte '+word+' = '+id)
  const all=Array(12).fill(0),selected=all.slice(),ids=[]
  const counts={'Missing XY':0,'Nonlinear or unset units':0,'Coincident stations':0,'Outside offset':0,'Outside azimuth':0,Matched:0}
  function visit(emit){
   for(const j of pool){
    if(id!==null&&raw(j,word)!==id)continue
    const {issue,distance,az}=acquisitionVector(j),signed=val(j,5),offset=basis?distance:Math.abs(signed)
    const status=issue||(offset<lo||offset>=hi?'Outside offset':
     (a<b?az>=a&&az<b:az>=a||az<b)?'Matched':'Outside azimuth')
    emit(j,status,az,distance,signed)
   }
  }
  visit((j,status,az)=>{
   counts[status]++
   if(status==='Matched'||status==='Outside azimuth')all[Math.floor(az/30)]++
   if(status==='Matched'){ids.push(j);selected[Math.floor(az/30)]++}
  })
  const checked=Object.values(counts).reduce((x,y)=>x+y,0)
  result.innerHTML=`<p role=status id=sectorCount>${ids.length} matched of ${checked} in scope</p>
   <p id=sectorFlags>${Object.entries(counts).slice(0,-1).map(([k,v])=>k+' '+v).join(' · ')}</p>
   <div class=row><button id=sectorInspect class=primary ${ids.length?'':'disabled'}>Inspect matches</button>
   <button id=sectorCSV ${checked?'':'disabled'}>Download scoped CSV</button></div>
   <div class=sectorLayout><div><canvas id=rose width=360 height=360 aria-label="Azimuth counts by 30 degree interval"></canvas>
   <small>Area shows trace count · blue within offset · gold matched</small></div>
   <div><table><tr><th>Grid °</th><th>In offset</th><th>Matched</th></tr>
   ${all.map((n,k)=>'<tr><td><button data-sector="'+k+'">'+k*30+'–'+(k+1)*30+'</button></td><td>'+n+'</td><td>'+selected[k]+'</td></tr>').join('')}</table></div></div>`
  drawRose(all,selected)
  result.querySelectorAll('[data-sector]').forEach(el=>el.onclick=()=>{
   $('azStart').value=30*el.dataset.sector;$('azEnd').value=30*(+el.dataset.sector+1)
   $('sectorRun').click();result.querySelector('[data-sector="'+el.dataset.sector+'"]').focus()
  })
  $('sectorInspect').onclick=()=>{
   linkTrace(ids[0]);usePool(ids,label)
   if(tab!==1){sectionType=3;switchTab(1)}
  }
  $('sectorCSV').onclick=()=>{
   const chunks=['Source trace,Line ID,Signed offset,XY distance,Grid azimuth deg,Status,Coordinate scalar,Unit code,Source X,Source Y,Receiver X,Receiver Y,Criteria,Prior filter,File\n']
   let rows=''
   const suffix=[label,prior,D.name].map(csvText).join(',')
   visit((j,status,az,distance,signed)=>{
    rows+=[sourceId(j),id,signed,distance,az,status,raw(j,71,2),raw(j,89,2),val(j,11),val(j,12),val(j,13),val(j,14),suffix].join(',')+'\n'
    if(rows.length>1048576){chunks.push(rows);rows=''}
   })
   download(new Blob([...chunks,rows],{type:'text/csv'}),'sectors.csv')
  }
 }
 $('sectorRun').click()
}
function drawRose(all,selected){
 const ctx=$('rose').getContext('2d'),peak=Math.max(...all,1)
 ctx.translate(180,180)
 ctx.fillStyle='#101924';ctx.fillRect(-180,-180,360,360)
 for(const bins of [all,selected]){
  ctx.fillStyle=bins===all?'#377ba7':'#ffc467'
  bins.forEach((count,k)=>{
   const start=k*Math.PI/6-Math.PI/2
   ctx.beginPath();ctx.moveTo(0,0)
   ctx.arc(0,0,140*Math.sqrt(count/peak),start+.012,start+Math.PI/6-.012)
   ctx.fill()
  })
 }
 ctx.strokeStyle='#aaccee66'
 for(const r of [70,140]){ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);ctx.stroke()}
 ctx.fillStyle='#e3effa';ctx.font='16px monospace';ctx.textAlign='center'
 for(let k=0;k<12;k++){
  const a=k*Math.PI/6
  ctx.fillText(String(k*30),160*Math.sin(a),5-160*Math.cos(a))
 }
}

function mapTools(){
 panel('Map analysis',`<p>Grid statistics use the current selection. XY measurements assume projected linear coordinates. No automatic CRS conversion.</p>
 <label class=singleField>Coordinates ${choice('points',['Source','Receiver','CDP','Midpoint'],coords>=1&&coords<=3?coords-1:2)}</label>
 <h3>Distance</h3><div class=fields>${input('leftTrace','From trace',1)} ${input('rightTrace','To trace',D.count)}</div><div class=row><button onclick="measureDistance()">Measure</button></div>
 <h3>Fold grid</h3><div class=fields>${input('originX','Origin X',0)}${input('originY','Origin Y',0)}${input('cell','Cell size',25)}
 </div><div class=row><button id=computeFold onclick="binMap()">Compute fold</button></div>
 ${gatherOrigin()?'<button id=scanFold class=primary>Scan original file</button><p><small>All original records, ignoring selections and edits. Up to 300,000 occupied cells. Opening a cell replaces unsaved work.</small></p>':''}
 <div id=mapResult></div>`)
 if($('scanFold'))$('scanFold').onclick=scanFoldFile
 for(const id of ['points','originX','originY','cell'])$(id).oninput=()=>{$('mapResult').replaceChildren();warn('')}
}
function xy(j){
 if(!D.demo&&raw(j,89,2)!==1)return null
 if(num('points')===3&&(!raw(j,73)&&!raw(j,77)||!raw(j,81)&&!raw(j,85)))return null
 let index=[11,13,18,29][num('points')]
 const pair=[val(j,index),val(j,index+1)]
 return pair.every(Number.isFinite)&&(index===29||pair.some(Boolean))?pair:null
}
function measureDistance(){
 let i=num('leftTrace')-1,j=num('rightTrace')-1
 if(![i,j].every(k=>Number.isInteger(k)&&k>=0&&k<D.count))return warn('Enter local trace numbers')
 $('mapResult').replaceChildren();warn('')
 const first=xy(i),last=xy(j)
 if(!first||!last)return warn('Requires valid linear XY at both locations.')
 const [x,y]=first,[a,b]=last
 if(x===a&&y===b){$('mapResult').textContent='Distance 0 · bearing undefined';return}
 $('mapResult').textContent='Distance '+Math.hypot(a-x,b-y).toFixed(3)+' coordinate units · bearing '+((360+Math.atan2(a-x,b-y)*180/Math.PI)%360).toFixed(2)+'°'
}
// Use decimal grid ticks and the original integer words. In particular,
// floor((0.3 - 0.1) / 0.1) must be 2, including for scaled midpoints.
function foldGrid(){
 const fields=['originX','originY','cell'].map(id=>$(id).value),mode=num('points')
 return {...makeFoldGrid(fields,mode,raw,D.demo,D.su),mode,point:$('points').selectedOptions[0].text}
}
function makeFoldGrid(fields,mode,read,demo,su){
 if(fields.some(s=>!/^-?(?:\d+\.?\d*|\.\d+)$/.test(s)||!Number.isFinite(+s)||s.length>32)||+fields[2]<=0)
  throw Error('Use decimal origins and a positive decimal spacing without exponents.')
 const places=Math.max(...fields.map(s=>s.split('.')[1]?.length||0))
 const scale=10n**BigInt(places)
 const [ox,oy,step]=fields.map(s=>{
  const [a,b='']=s.split('.')
  return BigInt(a+b.padEnd(places,'0'))
 })
 function decimal(t,precision=places){
  const digits=String(t<0n?-t:t).padStart(precision+1,'0')
  return (t<0n?'-':'')+(precision?digits.slice(0,-precision)+'.'+digits.slice(-precision):digits)
 }
 function index(word,mul,div,origin){
  const n=BigInt(word)*mul*scale-origin*div,d=div*step
  return Number(n/d-(n%d<0n?1n:0n))
 }
 const byte=[73,81,181,73][mode]
 function locate(j){
  if((!demo&&read(j,89,2)!==1)||(su&&mode===2))return null
  let x=read(j,byte),y=read(j,byte+4)
  if(!x&&!y)return null
  const s=read(j,71,2),mul=BigInt(s>0?s:1)
  let div=BigInt(s<0?-s:1)
  if(mode===3){
   const gx=read(j,81),gy=read(j,85)
   if(!gx&&!gy)return null
   x+=gx;y+=gy;div*=2n
  }
  return [index(x,mul,div,ox),index(y,mul,div,oy)]
 }
 function bounds({x,y}){
  const left=ox+BigInt(x)*step,bottom=oy+BigInt(y)*step
  return [left,left+step,bottom,bottom+step].map(t=>decimal(t))
 }
 function center({x,y}){
  return [ox+BigInt(x)*step,oy+BigInt(y)*step].map(t=>decimal(10n*t+5n*step,places+1))
 }
 return {locate,bounds,center,fields}
}
// Full-file scans retain endpoint IDs, never a survey-sized trace list.
function addFold(bins,pair,j,off,az,next){
 const [x,y]=pair
 if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))throw Error('Increase cell size to resolve bin indices.')
 const key=x+','+y
 let v=bins.get(key)
 if(!v){
  if(bins.size>=300000)throw Error('More than 300,000 occupied cells. Increase cell size. No partial map opened.')
  v={x,y,first:j,last:j,count:0,near:Infinity,far:0,mask:0,directions:0}
  bins.set(key,v)
 }else{
  if(next)next[v.last]=j
  v.last=j
 }
 if(Number.isFinite(az)){v.mask|=1<<Math.floor(az/30);v.directions++}
 v.near=Math.min(v.near,off);v.far=Math.max(v.far,off);v.count++
}
// Sort off the UI thread. Float64 preserves safe integer grid indices and source IDs.
function packFold(bins){
 const rows=[...bins.values()].sort((a,b)=>b.y-a.y||a.x-b.x)
 const data=new Float64Array(rows.length*9)
 let p=0
 for(const v of rows){
  data[p++]=v.x;data[p++]=v.y;data[p++]=v.first;data[p++]=v.last
  data[p++]=v.count;data[p++]=v.near;data[p++]=v.far;data[p++]=v.mask;data[p++]=v.directions
 }
 return data
}
function packedFoldCells(data){
 const length=data.length/9
 function at(i){
  const p=i*9
  return {i,x:data[p],y:data[p+1],first:data[p+2],last:data[p+3],count:data[p+4],
   near:data[p+5],far:data[p+6],mask:data[p+7],directions:data[p+8]}
 }
 function find(x,y){
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))return
  let lo=0,hi=length
  while(lo<hi){
   const i=Math.floor((lo+hi)/2),cmp=y-data[9*i+1]||data[9*i]-x
   if(!cmp)return at(i)
   if(cmp<0)lo=i+1
   else hi=i
  }
 }
 return {length,at,find,*[Symbol.iterator](){for(let i=0;i<length;i++)yield at(i)}}
}
function scanFoldFile(){
 const origin=gatherOrigin(),original=D,result=$('mapResult')
 let grid
 try{grid=foldGrid()}catch(e){return warn(e.message)}
 const controls=[...lab.querySelectorAll('input,select,button:not(.close)')]
 const job=decodeJob()
 warn('');result.innerHTML='<p id=foldProgress role=status>Reading original headers…</p><progress id=foldBar></progress><button id=cancelFold>Cancel scan</button>'
 const status=$('foldProgress'),bar=$('foldBar')
 bar.max=origin.total
 controls.forEach(el=>el.disabled=true)
 function onClose(){if(!lab.open||!status.isConnected)stop()}
 function stop(){
  job.terminate()
  lab.removeEventListener('close',onClose)
  controls.forEach(el=>el.disabled=false)
 }
 function fail(message){
  stop()
  if(result.isConnected)result.textContent='Incomplete · '+message
 }
 lab.addEventListener('close',onClose)
 $('cancelFold').onclick=()=>fail('Scan cancelled. Selection unchanged.')
 job.onerror=e=>fail(e.message||'Header scan failed')
 job.onmessage=({data:d})=>{
  if(!lab.open||!status.isConnected||original!==D)return stop()
  if(d.error)return fail(d.error)
  if(d.scanned!=null){
   bar.value=d.scanned
   status.textContent=d.scanned+' / '+origin.total+' original records · '+d.occupied+' occupied cells'
   return
  }
  stop()
  result.replaceChildren()
  renderFold(grid,packedFoldCells(d.packed),d.excluded,null,origin,d.conflicts)
 }
 job.postMessage({f:origin.source,options:origin.options,overlay:true,
  lookup:{total:origin.total,fixed:origin.fixed,fold:{fields:grid.fields,mode:grid.mode}}})
}
function binMap(){
 $('mapResult').replaceChildren();warn('')
 const bins=new Map(),next=new Int32Array(D.count).fill(-1)
 let grid,excluded=0
 try{
  grid=foldGrid()
  for(const j of pool){
   const pair=grid.locate(j)
   if(!pair){excluded++;continue}
   addFold(bins,pair,j,Math.abs(val(j,5)),acquisitionVector(j).az,next)
  }
 }catch(e){return warn(e.message)}
 const cells=[...bins.values()].sort((a,b)=>b.y-a.y||a.x-b.x)
 cells.forEach((v,i)=>v.i=i)
 renderFold(grid,cells,excluded,next,null,0,(x,y)=>bins.get(x+','+y))
}
function renderFold(grid,cells,excluded,next,origin=null,conflicts=0,find=cells.find){
 const result=$('mapResult')
 if(!cells.length)return warn('No valid linear coordinates for these bins. Excluded XY '+excluded)
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity,max=0
 for(const v of cells){
  xmin=Math.min(xmin,v.x);xmax=Math.max(xmax,v.x);ymin=Math.min(ymin,v.y);ymax=Math.max(ymax,v.y)
  max=Math.max(max,v.count)
 }
 const scope=origin?'Original file / '+origin.total+' records / '+conflicts+' length conflicts / edits and filters excluded':
  D.region?'Extract':isWindow()?'Loaded window':'Loaded selection'
 const sectors=v=>v.mask.toString(2).replaceAll('0','').length
 function members(v){
  const ids=[]
  for(let j=v.first;j>=0;j=next[j])ids.push(j)
  return ids
 }
 const unit=(D.bin&&['','m','ft'][new DataView(D.bin).getUint16(54,D.little)])||'file units'
 result.innerHTML=`<p>${cells.length} occupied bins · max fold ${max} · excluded XY ${excluded} · +Y up · ${unit} · ${scope}</p>
 <div class=row><label>Color ${choice('foldLayer',['Trace fold','Occupied 30° sectors'],0)}</label>0 <span style="display:inline-block;width:110px;height:10px;background:linear-gradient(90deg,${ramps[2].join(',')})"></span><small id=foldScale></small></div>
 <canvas width=600 height=300 id=foldMap aria-label="Occupied bins. Use the cell controls below for keyboard access."></canvas>
 <div class=row><button id=foldPrev>Previous</button>${input('foldX','Index X','',1)}${input('foldY','Index Y','',1)}
 <button id=foldFind>Find cell</button><button id=foldNext>Next</button></div>
 <p id=foldReadout role=status></p>
 <div class=row><button class=primary id=foldInspect disabled>${origin?'Open original cell':'Inspect traces'}</button>
 <button id=foldCSV>Export cells CSV</button>${origin?'<small>Open a cell to export its trace map. This replaces unsaved work.</small>':'<button id=foldMembers>Trace membership CSV</button>'}</div>
 <p><small>Lower edges included, upper edges excluded. Coverage counts 30° sectors clockwise from +Y. Repeated clicks cycle cells sharing a marker. Color shows the highest value there.</small></p>`
 const canvas=$('foldMap'),ctx=canvas.getContext('2d'),colors=ramp(ramps[2])
 const width=xmax-xmin+1,height=ymax-ymin+1,scale=Math.min(576/width,276/height)
 const left=(600-width*scale)/2,top=(300-height*scale)/2
 const dense=scale<6,markers=new Map()
 const key=(u,v)=>Math.floor(u/6)+100*Math.floor(v/6)
 function position(v){
  if(!v)return
  v.u=left+(v.x-xmin+.5)*scale;v.v=top+(ymax-v.y+.5)*scale
  if(dense){
   v.u=Math.floor(v.u/6)*6+3;v.v=Math.floor(v.v/6)*6+3
  }
  return v
 }
 // Keep numeric indices and both maxima so changing layers touches only visible markers.
 if(dense)for(const v of cells){
  position(v)
  const k=key(v.u,v.v)
  if(!markers.has(k))markers.set(k,{ids:[],fold:0,coverage:0})
  const group=markers.get(k)
  group.ids.push(v.i)
  group.fold=Math.max(group.fold,v.count)
  group.coverage=Math.max(group.coverage,sectors(v))
 }
 let current=null,background
 function draw(){
  const coverage=num('foldLayer')===1,peak=coverage?12:max
  const metric=v=>coverage?sectors(v):v.count
  $('foldScale').textContent=peak+(dense?' · grouped markers':'')
  ctx.fillStyle='#101924';ctx.fillRect(0,0,600,300)
  function paintCell(v,value){
   const size=dense?6:scale
   ctx.fillStyle='rgb('+colors[Math.round(1023*value/peak)]+')'
   ctx.fillRect(v.u-size/2,v.v-size/2,size,size)
  }
  if(dense){
   for(const group of markers.values())paintCell(position(cells.at(group.ids[0])),coverage?group.coverage:group.fold)
  }else for(const v of cells)paintCell(position(v),metric(v))
  background=ctx.getImageData(0,0,600,300)
  select(current)
 }
 function select(v,message='Select a cell or use Next.'){
  current=position(v)||null
  ctx.putImageData(background,0,0)
  $('foldInspect').disabled=!v
  if(!v){$('foldReadout').textContent=message;return}
  $('foldX').value=v.x;$('foldY').value=v.y
  ctx.beginPath();ctx.arc(v.u,v.v,8,0,2*Math.PI)
  ctx.strokeStyle='#101924';ctx.lineWidth=5;ctx.stroke()
  ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke()
  const [a,b,c,d]=grid.bounds(v),group=markers.get(key(v.u,v.v))?.ids
  const preview=[]
  if(!origin)for(let j=v.first;j>=0&&preview.length<6;j=next[j])preview.push(sourceId(j))
  $('foldReadout').textContent=(group?.length>1?'Marker '+(group.indexOf(v.i)+1)+' of '+group.length+' · ':'')+
   'X ['+a+', '+b+') · Y ['+c+', '+d+') · Fold '+v.count+' · |Offset| '+v.near+'–'+v.far+
   ' · Sectors '+sectors(v)+'/12 · Valid directions '+v.directions+
   (origin?' · First / last source ID '+v.first+' / '+v.last:' · Source IDs '+preview.join(', ')+(v.count>6?' …':''))
 }
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect(),u=(e.clientX-r.left)*600/r.width,v=(e.clientY-r.top)*300/r.height
  if(dense){
   const group=markers.get(key(u,v))?.ids
   select(group&&cells.at(group[(group.indexOf(current?.i)+1)%group.length]),'Empty marker.')
  }else select(find(xmin+Math.floor((u-left)/scale),ymax-Math.floor((v-top)/scale)),'Empty cell.')
 }
 $('foldLayer').onchange=draw
 $('foldNext').onclick=()=>select(cells.at(((current?.i??-1)+1)%cells.length))
 $('foldPrev').onclick=()=>select(cells.at(((current?.i??0)+cells.length-1)%cells.length))
 $('foldX').oninput=$('foldY').oninput=()=>select(null,'Choose Find cell to check the indices.')
 $('foldFind').onclick=()=>select($('foldX').value&&$('foldY').value&&find(num('foldX'),num('foldY')),'No occupied cell at these indices.')
 $('foldInspect').onclick=()=>{
  if(!current)return
  const label=grid.point+' cell '+current.x+','+current.y+' / origin X,Y and size '+grid.fields.join(',')
  if(origin)return openGather(origin,{fold:{fields:grid.fields,mode:grid.mode,x:current.x,y:current.y,count:current.count},label})
  const ids=members(current)
  linkTrace(ids[0]);usePool(ids,label)
  if(tab!==1){sectionType=3;switchTab(1)}
 }
 function exportBins(detail){
  const chunks=[(detail?'Source trace,Signed offset,Azimuth deg':'CenterX,CenterY,Fold,MinAbsOffset,MaxAbsOffset,Occupied sectors,Valid directions')+
   ',Index X,Index Y,Lower X,Upper X,Lower Y,Upper Y,Origin X,Origin Y,Cell size,Coordinates,Unit,Selection filter,File,Scope,Excluded XY,First source ID,Last source ID\n']
  const suffix=[...grid.fields,grid.point,unit,csvText(origin?'':gatherSelection),csvText(D.name),scope,excluded].join(',')
  let rows=''
  for(const v of cells){
   const bounds=grid.bounds(v),tail=[v.x,v.y,...bounds,suffix,origin?v.first:sourceId(v.first),origin?v.last:sourceId(v.last)].join(',')
   if(detail){
    for(let j=v.first;j>=0;j=next[j])rows+=[sourceId(j),val(j,5),acquisitionVector(j).az,tail].join(',')+'\n'
   }else{
    rows+=[...grid.center(v),v.count,v.near,v.far,sectors(v),v.directions,tail].join(',')+'\n'
   }
   if(rows.length>1048576){chunks.push(rows);rows=''}
  }
  download(new Blob([...chunks,rows],{type:'text/csv'}),detail?'bin-traces.csv':'bins.csv')
 }
 $('foldCSV').onclick=()=>exportBins(false)
 if(!origin)$('foldMembers').onclick=()=>exportBins(true)
 draw()
}

// A standalone, script-free report. Keep client details in the open dialog only.
// Preserve both extrema when many traces share a plot column.
function amplitudePlot(count,value,label){
 const width=Math.min(720,count)
 if(!width)return ''
 let peak=0
 for(let i=0;i<count;i++)if(value(i)>peak)peak=value(i)
 if(!peak)return ''
 const y=v=>+(100-95*v/peak).toFixed(2)
 let bars='',line='',join=false
 for(let x=0;x<width;x++){
  let low=Infinity,high=0
  for(let i=Math.floor(x*count/width);i<Math.floor((x+1)*count/width);i++){
   const v=value(i)
   if(!Number.isFinite(v))continue
   low=Math.min(low,v);high=Math.max(high,v)
  }
  if(low===Infinity){join=false;continue}
  const pos=+((x+.5)*720/width).toFixed(2)
  bars+='M'+pos+' '+y(low)+'V'+(y(high)-.6)
  line+=(join?'L':'M')+pos+' '+y(high)
  join=true
 }
 return `<section style="break-inside:avoid"><h3>Trace RMS · ${label}</h3>
 <svg viewBox="0 0 720 108" width="100%" role="img" aria-label="Trace RMS from zero to ${peak}">
 <rect width="720" height="108" fill="#f1f7f7"/><path d="M0 100H720M0 52.5H720M0 5H720" stroke="#ccdddd"/>
 <path d="${bars}" stroke="#599f9d"/><path d="${line}" fill="none" stroke="#086663" stroke-width="1.6"/></svg>
 <small>Records 1–${count} · Linear scale from 0 to ${peak.toPrecision(5)} · Original amplitudes${count>width?' · Min–max per column':''}</small></section>`
}
function clientReport(){
 const esc=escapeText
 const fmt=x=>Number.isFinite(x)?Number(x.toPrecision(6)).toLocaleString('en-US',{maximumSignificantDigits:6}):'Unavailable'
 const field=id=>esc($(id).value.trim()||'Not supplied')
 const flagged=new Set()
 let valid=0,missing=0,squares=0,peak=0,above=0,predicted=0,outside=0
 const ranges={}
 if(!D.shape){
  for(const i of [1,2,3,5,11,12,13,14,15,16,17,20,21]){
   if(D.su&&!D.mapping&&i>=20)continue
   let low=Infinity,high=-Infinity
   for(const j of pool){
    const v=val(j,i)
    if(Number.isFinite(v)){low=Math.min(low,v);high=Math.max(high,v)}
   }
   ranges[fields[i][0]+' · byte '+fields[i][1]]=low===Infinity?'Unavailable':low+' to '+high
  }
 }
 for(const j of pool){
  const length=D.variable?val(j,16)||D.binaryN||D.n:D.n
  const bad=stats[4*j+3],n=length-bad
  missing+=bad
  if(n){valid+=n;squares+=n*stats[4*j]**2;peak=Math.max(peak,stats[4*j+1])}
  if(overlayData)for(let k=0;k<length;k++){
   const x=overlayData[j*D.n+k]
   if(Number.isFinite(x)){predicted++;if(x>=threshold)above++;if(x<0||x>1)outside++}
  }
 }
 const findings=Object.entries(issues).map(([label,ids])=>{
  for(const j of ids)flagged.add(j)
  return '<tr><td>'+esc(label)+'</td><td>'+ids.length+'</td><td>'+fmt(100*ids.length/pool.length)+'%</td><td>'+ids.slice(0,8).map(sourceId).join(', ')+'</td></tr>'
 }).join('')
 const scope=D.demo?'Synthetic demonstration':D.region?'Extracted region · findings use source IDs':isWindow()?'Partial file · loaded window':'Loaded dataset'
 const interval=D.depthStep?D.depthStep+' m':D.dt?D.dt+' ms':timingIssue?'Unresolved timing':'Sample indices'
 const grid=volume?Y.length+' × '+X.length+' observed bins · '+G.reduce((n,j)=>n+(j<0),0)+' empty in loaded grid':'Trace order'
 const table=obj=>'<table>'+Object.entries(obj).map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+esc(v)+'</td></tr>').join('')+'</table>'
 const doc=`<!doctype html><html lang="en"><meta charset="utf-8"><title>Seismic QC · ${esc(D.name)}</title>
 <style>@page{size:A4;margin:17mm}body{font:14px/1.5 system-ui;color:#152f40;max-width:840px;margin:32px auto;padding:0 16px;overflow-wrap:anywhere}
 header{border-top:6px solid #087a76;padding-top:15px}header,b{color:#086663}h1{font-size:29px;margin:10px 0}h2{font-size:18px;break-after:avoid;margin:24px 0 8px}
 aside{padding:12px 16px;border-left:4px solid #b17716;background:#fff6df}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:6px;border-bottom:1px solid #ccd8df}th{color:#385466}tr{break-inside:avoid}p{white-space:pre-wrap}footer{margin-top:24px;border-top:1px solid #087a76;padding-top:12px}@media print{body{margin:0;padding:0;font-size:10pt}td,th{font-size:9pt}}</style>
 <header>SEIS3D 4.64.0 &nbsp; / &nbsp; DELIVERY REVIEW &nbsp; / &nbsp; ${new Date().toISOString().slice(0,10)} UTC</header>
 <h1>Seismic quality control</h1>
 <p><b>Client</b> ${field('clientName')} &nbsp; <b>Project</b> ${field('projectName')} &nbsp; <b>Reviewer</b> ${field('reviewer')}</p>
 <aside><strong>${esc(scope)} · ${pool.length} selected of ${D.count} loaded traces</strong><br>${flagged.size} distinct selected traces triggered at least one check. Screening flags require interpretation. This report does not certify acceptance.</aside>
 <h2>Deliverable and scope</h2>${table({'Source':D.name,'Data':D.demo?'Demo':D.shape?D.format||(D.options?.axes?'NumPy · '+D.options.axes.file:'Array · index axes'):(D.su?'SU':'SEG-Y rev '+D.rev)+(D.little?' · little endian':' · big endian'),'Loaded traces':D.region?D.count+' · '+D.region:metric(0,-1)+'–'+metric(D.count-1,-1)+' of '+(D.total||D.count),'Geometry':grid,'Samples per trace':(D.variable?'Up to ':'')+D.n,'First sample':D.depthStep?D.depthOrigin+' m':D.dt?originTime+' ms':'Index 0','Effective interval':interval,'Binary interval':D.bin?(D.binaryDt||0)+' ms':'Not applicable','Interval override':D.options?.interval?D.options.interval+' µs':'None'})}
 <h2>Amplitude evidence</h2>${table({'Finite samples':valid,'Non-finite samples':missing,'Sample-weighted RMS':valid?fmt(Math.sqrt(squares/valid)):'Unavailable','Absolute peak':valid?fmt(peak):'Unavailable'})}
 <p>Original decoded amplitudes, excluding non-finite values and padding. Header checks use current in-memory values. Dead means every sample is finite and zero. The peak threshold uses the upper middle nonzero trace peak in the selection.</p>
 ${amplitudePlot(pool.length,i=>stats[4*pool[i]],'Selection order')}
 ${selectionCoverage?.render()||''}
 ${gridFootprint()}
 ${headerMode(D)==='Acquisition'&&shots.length<D.count?'<h2>Shot gathers · first 20 selected groups</h2><p>'+shotNote+'</p>'+shotTable(shotSummary()):''}
 <h2>Trace findings</h2><table><thead><tr><th>Check</th><th>Traces</th><th>Share</th><th>First IDs</th></tr></thead><tbody>${findings}</tbody></table>
 <p>Counts overlap. Repeated bins use the loaded grid and may be expected in prestack data. Entirely missing lines require a planned survey grid. Timing comparisons use the first loaded trace. Export QC CSV for the complete flagged IDs.</p>
 ${D.format?'<h2>Source information</h2><p>'+esc(D.region||'Full input')+' · '+esc(D.indexAxes?'Missing ZGY step · index positions used':D.format==='ZGY'?'Survey annotation axes':D.bins?'Trace bin columns':'Index axes')+'</p><p>'+esc(D.text.slice(0,1500))+(D.text.length>1500?'…':'')+'</p>':D.shape?'<p>Array inputs have no native trace headers. Verify axes, units and timing against source metadata.</p>':'<h2>Selected trace header ranges</h2>'+table(ranges)+'<p>Byte positions start at 1. Coordinates include the trace scalar. Confirm units and CRS independently. Interval words are in µs.</p>'}
 ${overlayData?'<h2>AI layer screening</h2>'+table({'Array':overlayName,'Finite predictions':predicted,['At or above '+threshold]:above,'Outside [0, 1]':outside})+'<p>Range checks apply to probabilities. Confirm registration and compare against labeled references to assess accuracy.</p>':''}
 ${selectionGrid?.render()||''}
 ${locationReport()}
 ${Object.keys(extraEvidence).length?'<h2>Additional checks</h2>'+table(extraEvidence):''}
 <h2>Reproduction details</h2><p>${esc(criteria)}</p>
 ${table({'Header checks':scopeNote(D),'Grid bytes':D.shape?'Array axes':D.su&&!D.mapping?'Unmapped':(D.mapping||[189,193]).join(', '),'Display processing (excluded)':pipeline||'None','Source IDs in order':compactIds(pool.map(sourceId))})}
 <h2>Review notes and agreed criteria</h2><p>${field('reviewNotes')}</p>
 <footer>Reviewer sign-off _______________________ &nbsp; Date ______________</footer></html>`
 download(new Blob([doc],{type:'text/html;charset=utf-8'}),'Seis3D-QC.html')
}

function arrayBin(d,j,i){
 const k=j+(d.offset||0),width=d.shape.at(-2)
 const [origin,step]=i===20?d.options.axes.inline:d.options.axes.crossline
 return origin+step*(i===20?Math.floor(k/width):k%width)
}
function curvePanel(file,curves,data){
 panel('Well log',`<div class=scopeLine><strong>${escapeText(file.name)}</strong>${data.length/curves.length} rows · ${escapeText(curves[0])}</div>
 <label class=singleField>Curve ${choice('wellCurve',curves.slice(1))}</label><p id=curveStats></p>
 <canvas id=logPlot width=1000 height=450></canvas><output id=logPick></output>`)
 const cv=$('logPlot'),g=cv.getContext('2d'),n=curves.length
 const fmt=x=>Number(x.toPrecision(7))
 function draw(){
  const j=num('wellCurve')+1
  let lo=Infinity,hi=-Infinity,a=Infinity,b=-Infinity,count=0,last=false
  for(let i=0;i<data.length;i+=n){
   a=Math.min(a,data[i]);b=Math.max(b,data[i])
   const v=data[i+j]
   if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);count++}
  }
  $('curveStats').textContent=count?fmt(lo)+' to '+fmt(hi)+' · '+count+' valid · '+(data.length/n-count)+' missing':'No valid samples'
  $('logPick').textContent=''
  g.clearRect(0,0,1000,450);g.font='18px monospace';g.fillStyle=theme[4]
  g.strokeStyle=gridInk
  for(let k=0;k<=5;k++){
   g.beginPath();g.moveTo(125,26+80*k);g.lineTo(975,26+80*k);g.stroke()
   g.fillText(+(a+(b-a)*k/5).toPrecision(7),6,32+80*k)
  }
  if(count){
   g.fillText(fmt(lo),125,18)
   g.textAlign='right';g.fillText(fmt(hi),975,18);g.textAlign='left'
  }
  g.strokeStyle=theme[6];g.lineWidth=2;g.beginPath()
  for(let i=0;i<data.length;i+=n){
   const v=data[i+j],x=125+850*(v-lo)/(hi-lo||1),y=26+400*(data[i]-a)/(b-a||1)
   if(!Number.isFinite(v)){last=false;continue}
   if(last)g.lineTo(x,y)
   else{g.moveTo(x,y);g.fillRect(x-2,y-2,4,4)}
   last=true
  }
  g.stroke()
  cv.onclick=e=>{
   const pos=a+(e.offsetY/cv.clientHeight*450-26)*(b-a)/400
   let row=0
   for(let i=n;i<data.length;i+=n)if(Math.abs(data[i]-pos)<Math.abs(data[row]-pos))row=i
   $('logPick').textContent=curves[0]+' '+data[row]+' · '+curves[j]+' '+(Number.isFinite(data[row+j])?fmt(data[row+j]):'missing')
  }
 }
 $('wellCurve').onchange=draw;draw()
}
function exchangePanel(file,epc){
 panel('Import data','<p id=importState>Inspecting local file…</p><div id=exchangeFields></div>')
 const marker=$('importState'),job=new Worker('exchange.js')
 function stop(){job.terminate();lab.removeEventListener('close',closed)}
 function closed(){if(!lab.open||!marker.isConnected)stop()}
 function fail(message){stop();if(marker.isConnected){marker.textContent='Import stopped';warn(message);$('exchangeFields').replaceChildren()}}
 lab.addEventListener('close',closed)
 job.onerror=e=>fail(e.message||'Reader unavailable')
 let item,sidecar
 job.onmessage=({data:d})=>{
  if(!marker.isConnected||!lab.open)return stop()
  if(d.error)return fail(d.error)
  if(d.xml){
   const paths=[]
   for(const xml of d.xml){
    if(/<!DOCTYPE/i.test(xml))return fail('EPC declarations unsupported')
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    if(doc.documentElement.localName.endsWith('ContinuousProperty'))
     for(const node of doc.getElementsByTagNameNS('*','PathInHdfFile'))paths.push(node.textContent.trim())
   }
   if(!paths.length)return fail('No RESQML continuous property paths in EPC')
   return job.postMessage({file,paths})
  }
  if(d.curves){stop();return curvePanel(file,d.curves,d.data)}
  if(d.values){
   stop();closeLab()
   const array=new File([npHeader(item.shape),d.values],file.name+'.npy')
   const exchange={name:file.name,dataset:item.name,kind:epc?'RESQML':file.name.toLowerCase().endsWith('.zip')?'Zarr':file.name.split('.').pop().toUpperCase()}
   openFile(array,0,false,{sidecar,exchange})
   return
  }
  marker.textContent=file.name+' · '+d.catalog.length+(d.catalog.length===1?' available array':' available arrays')
  $('exchangeFields').innerHTML=`<label class=singleField>Dataset ${choice('exchangeKey',d.catalog.map(v=>v.name+'  ['+v.shape.join(' × ')+']'))}</label>
   <p id=exchangeShape></p><h3>Survey axes</h3>
   <label class=singleField>Vertical units ${choice('exchangeUnit',['Index only','Time (ms)','Depth (m)','Time (s)'])}</label>
   <div class=fields id=exchangeAxes>${input('exIL','First inline',1,1)+input('exDI','Inline step',1,1)+input('exXL','First crossline',1,1)+input('exDX','Crossline step',1,1)+input('exZ','First sample coordinate',0)+input('exDZ','Sample interval',1)}</div>
   <p>Verify array order, physical units and null values. Samples convert to Float32. Array import omits acquisition headers, world coordinates and external masks.</p>
   <div class=actions><button onclick="closeLab()">Cancel</button><button class=primary id=exchangeLoad>Load array</button></div>`
  function units(){$('exchangeAxes').hidden=!num('exchangeUnit')}
  function select(){
   item=d.catalog[num('exchangeKey')]
   const a=item.axes
   $('exchangeShape').textContent=(item.shape.length===3?'Inline × crossline × sample':'Trace × sample')+' · '+item.shape.join(' × ')
   $('exchangeUnit').value=a?.vertical[2]==='ms'?1:a?.vertical[2]==='m'?2:0
   const vals=a?[...a.inline,...a.crossline,...a.vertical]:[1,1,1,1,0,1]
   ;['exIL','exDI','exXL','exDX','exZ','exDZ'].forEach((id,i)=>$(id).value=vals[i])
   units()
  }
  $('exchangeKey').onchange=select;$('exchangeUnit').onchange=units;select()
  $('exchangeLoad').onclick=()=>{
   const unit=num('exchangeUnit'),scale=unit===3?1000:1
   if(unit){
    if([...$('exchangeAxes').querySelectorAll('input')].some(e=>!e.value||!e.validity.valid)||!num('exDI')||!num('exDX')||num('exDZ')<=0)return warn('Check axes and sample interval')
    const axes={schema:'seis3d.axes.v1',shape:item.shape,inline:[num('exIL'),num('exDI')],crossline:[num('exXL'),num('exDX')],vertical:[num('exZ')*scale,num('exDZ')*scale,unit===2?'m':'ms']}
    sidecar=new File([JSON.stringify(axes)],file.name+'.npy.json')
   }
   const index=num('exchangeKey')
   $('exchangeFields').replaceChildren();marker.textContent='Decoding '+item.name+'…';warn('')
   job.postMessage({index})
  }
 }
 job.postMessage({file:epc||file,epc:!!epc})
}
function openSurveyFiles(files){
 const all=Array.from(files)
 if(!all.length)return
 const epc=all.find(f=>/\.epc$/i.test(f.name)),hdf=all.find(f=>/\.(h5|hdf5)$/i.test(f.name))
 if(epc)return hdf&&all.length===2?exchangePanel(hdf,epc):say('Select the EPC and its matching HDF5 property file together')
 if(all.length===1&&/\.(vds|dlis|las|cbvs|segd|sgd|h5|hdf5|nc|nc4|cdf|mat|zip)$/i.test(all[0].name))return exchangePanel(all[0])
 if(/\.(rescue|mdio|zarr)$/i.test(all[0].name))return say('Unsupported native file. For Zarr v2 and MDIO v0 select a ZIP of the store.')
 const header=all.find(f=>/\.rsf$/i.test(f.name))
 if(all.length===2&&header)return readSurvey(header,all.find(f=>f!==header))
 const array=all.find(f=>/\.npy$/i.test(f.name)),sidecar=all.find(f=>/\.json$/i.test(f.name))
 if(all.length===2&&array&&sidecar)return openFile(array,0,false,{sidecar})
 if(sidecar||all.length>1)return say('Select one survey, an NPY with its .npy.json file, or an RSF pair.')
 openFile(all[0])
}
function readSurvey(file,payload=null,selected=null,overlay=false){
 worker?.terminate()
 if(D?.preview&&previousData)loadData(previousData)
 const job=worker=new Worker('formats.js')
 say('Reading '+file.name)
 function finish(){job.terminate();if(worker===job)worker=null}
 job.onerror=e=>{finish();failLoad(e.message||'Local reader unavailable')}
 job.onmessage=({data:d})=>{
  if(worker!==job)return
  if('progress' in d)return say('Reading '+file.name+' · '+d.progress+'%')
  finish()
  if(d.error)return failLoad(d.error)
  if(d.need){
   panel('RSF sample file',`<p>Select <strong>${escapeText(d.need)}</strong> to read the samples for ${escapeText(file.name)}. Both files stay on this device.</p><input type=file id=rsfSamples>`)
   $('rsfSamples').onchange=e=>{
    const binary=e.target.files[0]
    if(binary){closeLab();readSurvey(file,binary,selected,overlay)}
   }
   say('Waiting for RSF samples')
   return
  }
  if(d.choose){
   const {dims:[ny,nx,n],limit,labels}=d.choose
   const w=Math.min(nx,limit),h=Math.min(ny,Math.floor(limit/w))
   panel('Open a region',`<p>${escapeText(file.name)} · ${ny} × ${nx} traces · ${n} samples each</p>
   <p>Enter positions starting at 1. Choose up to ${limit.toLocaleString()} traces. QC and exports cover only this region.</p>
   <div class=row>${input('startY',escapeText(labels[0])+' · position',1,1)} ${input('heightY','Rows',h,1)}</div>
   <div class=row>${input('startX',escapeText(labels[1])+' · position',1,1)} ${input('widthX','Columns',w,1)}</div>
   <button id=readArea class=primary>Load region</button>`)
   $('readArea').onclick=()=>{
    const args=[num('startY')-1,num('startX')-1,num('heightY'),num('widthX')]
    const [y,x,rows,cols]=args
    if(!args.every(Number.isSafeInteger)||x<0||y<0||cols<1||rows<1||x+cols>nx||y+rows>ny||rows*cols>limit)return warn('Choose a valid region within the displayed limits.')
    closeLab();readSurvey(file,payload,args,overlay)
   }
   say('Choose a region')
   return
  }
  if(overlay==='reference'){
   comparePanel()
   try{reference=registerReference(d);comparisonReport();refreshComparison()}
   catch(e){warn(e.message)}
   return
  }
  if(overlay)return attach(d)
  if(d.region)regionSources.set(d,{file,payload})
  loadData(d)
  if(d.region){
   const change=document.createElement('button')
   change.textContent='Change region'
   change.onclick=()=>readSurvey(file,payload)
   $('status').append(change)
  }
 }
 job.postMessage({file,payload,selected})
}

// Keep compact per-trace summaries between decoded windows. Never join sample buffers.
const regionSources=new WeakMap()
function sourceId(j){
 const r=D.layout
 return D.sourceIds?.[j]??(r?(r.y+Math.floor(j/r.w))*r.dims[1]+r.x+j%r.w+1:metric(j,-1))
}
const criteria='Original samples. Near-dead below 1% of median live RMS. High peak above 8× median nonzero peak. Isolated peaks above 8× RMS and 4× every available immediate neighbor, or exact adjacent repeats on live traces (minimum 16 samples for repeats). Flat runs ≥4 nonzero samples, zero runs ≥25% (minimum 8), DC above half RMS, neighboring correlation below −0.8 or below 0.5 at zero lag and above 0.9 within ±4 samples. Adjacent comparisons require consecutive records within a shot or inline where available. Moveout can produce genuine shifts. Header comparisons use the first reviewed record. Offset tolerance is 5% or 2 length units. Repeated bins may be expected in gathers.'
function csvText(x){
 return '"'+String(x).replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"'
}
function compactIds(ids){
 const runs=[]
 for(let i=0;i<ids.length;i++){
  const first=ids[i]
  while(ids[i+1]===ids[i]+1)i++
  runs.push(ids[i]===first?first:first+'–'+ids[i])
 }
 return runs.join(', ')
}
class SurveyReview{
 constructor(data,size,full=false){
  this.data=data
  this.full=full
  if(data.format==='ZGY')this.coverage=new ZgyCoverage(data,full)
  this.lineByte=shotLineByte(data)
  this.stacked=headerMode(data)==='Stacked'
  this.flags={}
  this.peaks=new Float32Array(size)
  this.rms=new Float64Array(size)
  this.ids=new Uint32Array(size)
  this.bins=new Map()
  this.channels=new Map()
  this.count=this.valid=this.energy=this.bad=0
 }
 flag(name,id){(this.flags[name]??=[]).push(id)}
 duplicate(map,key,id,name){
  if(!map.has(key))map.set(key,id)
  else{
   const first=map.get(key)
   if(first!==null){this.flag(name,first);map.set(key,null)}
   this.flag(name,id)
  }
 }
 add(d,j,id){
  const i=this.count++,p=j*240
  this.ids[i]=id
  if(this.buffer!==d.headers.buffer){
   this.buffer=d.headers.buffer
   this.view=new DataView(this.buffer)
  }
  const word=(pos,size=4)=>this.view[size===4?'getInt32':'getInt16'](p+pos-1,d.little)
  const flag=name=>this.flag(name,id)
  const shotGroup=this.lineByte?shotKey(word(9),word(this.lineByte)):null
  let n=d.n
  if(this.plan){
   let pair
   if(d.bins)pair=d.bins[j]
   else if(!d.shape)pair=(this.data.mapping||[189,193]).map(pos=>word(pos))
   else if(d.cropAxis)pair=[d.cropAxis.y[Math.floor(j/d.shape[1])],d.cropAxis.x[j%d.shape[1]]]
   else if(d.options?.axes)pair=[arrayBin(d,j,20),arrayBin(d,j,21)]
   else pair=[Math.floor((id-1)/d.shape.at(-2)),(id-1)%d.shape.at(-2)]
   const count=this.plan.excluded.length
   if(!this.plan.add(...pair,id))flag(this.plan.excluded.length>count?'Outside survey footprint':'Outside planned grid')
  }
  if(this.full&&d.bins)this.duplicate(this.bins,d.bins[j].join(','),id,'Repeated inline / crossline')
  if(!d.shape&&!d.demo){
   const ns=word(115,2)&65535,dt=word(117,2)&65535
   if(d.variable)n=ns||d.binaryN||n
   const timing=[dt,word(109,2)*(d.su||!d.rev?1:scalar(word(215,2)))].join('/')
   this.firstTiming??=timing
   if(timing!==this.firstTiming)flag('Raw timing variation')
   if(this.full){
    if(!dt)flag('Missing trace interval')
    if(!ns)flag('Missing trace sample count')
    if(dt&&d.binaryDt&&Math.abs(dt-d.binaryDt*1000)>1e-6)flag('Binary / trace interval conflict')
    if(ns&&d.fixed&&ns!==d.n)flag('Fixed trace length conflict')
   }
   const units=word(89,2),scale=word(71,2),s=scalar(scale)
   this.units??=units
   this.scale??=scale
   if(!d.su&&(!units||units<1||units>4||units!==this.units))flag('Missing, invalid or varying coordinate units')
   if(scale!==this.scale||![0,1,10,100,1000,10000].includes(Math.abs(scale)))flag('Coordinate scalar variation or invalid value')
   const sx=word(73)*s,sy=word(77)*s,gx=word(81)*s,gy=word(85)*s
   if(word(29,2)===2)flag('Header marked dead')
   if(!d.su&&(units===2||units===3)){
    const factor=units===2?3600:1
    const invalid=(x,y)=>Math.abs(x)>180*factor||Math.abs(y)>90*factor
    if(this.stacked?d.rev>=1&&invalid(word(181)*s,word(185)*s):invalid(sx,sy)||invalid(gx,gy))
     flag('Coordinates outside declared angular range')
   }
   if(this.stacked){
    if(d.rev>=1&&!d.su&&!word(181)&&!word(185))flag('Zero CDP XY')
   }else{
    if(!sx&&!sy&&this.full)flag('Zero source XY')
    if(!gx&&!gy)flag('Zero receiver XY')
    const distance=Math.hypot(gx-sx,gy-sy)
    if(units===1&&(gx||gy)&&(sx||sy)&&Math.abs(distance-Math.abs(word(37)))>Math.max(2,.05*distance))flag('Offset differs from XY distance')
    const shot=word(9),channel=word(13),key=shotGroup??shot
    if(shot||channel||this.data.gatherOnly){
     if(!channel||!shot)flag('Missing shot or channel')
     else this.duplicate(this.channels,key+','+channel,id,'Repeated shot / channel')
     if(key===this.shot&&Math.abs(channel-this.channel)>1)flag('Channel gap in review order')
     this.shot=key;this.channel=channel
    }
   }
   if(this.full&&(!d.su||this.data.mapping)){
    const [a,b]=this.data.mapping||[189,193],y=word(a),x=word(b)
    this.duplicate(this.bins,y+','+x,id,'Repeated inline / crossline')
   }
  }
  // A change of line or shot is not evidence of a discontinuity.
  let group
  if(d.shape?.length===3)group=Math.floor(((d.offset||0)+j)/d.shape[1])
  else if(d.bins)group=d.bins[j][0]
  else if(!d.shape)group=this.stacked||d.demo?word(this.data.mapping?.[0]||189):(shotGroup??word(9))
  const record=this.full?id:sourceId(j)
  if(group!==this.group||record!==this.lastId+1)this.prev=null
  this.group=group;this.lastId=record
  const a=d.values.subarray(j*d.n,j*d.n+n)
  let sum=0,sq=0,peak=0,valid=0,run=0,flat=false,mute=false
  for(let k=0;k<n;k++){
   const x=a[k]
   if(!Number.isFinite(x)){run=0;continue}
   valid++;sum+=x;sq+=x*x;peak=Math.max(peak,Math.abs(x))
   run=x===a[k-1]?run+1:1
   if(x&&run>=4)flat=true
   if(!x&&run>=Math.max(8,n/4))mute=true
  }
  this.energy+=sq;this.valid+=valid;this.bad+=n-valid
  if(this.coverage){
   this.coverage.add(d,j,id,this.full,valid,peak)
   if(this.coverage.known){
    const absent=d.absentSamples[j]
    if(absent===n)flag('ZGY · no stored samples')
    else if(absent)flag('ZGY · partly stored trace')
    if(n-valid>absent)flag('ZGY · stored non-finite samples')
   }
  }
  this.peaks[i]=peak
  const rms=this.rms[i]=valid?Math.sqrt(sq/valid):NaN
  if(this.full&&valid===n&&!peak)flag('Dead traces')
  if(this.full&&valid<n)flag('Non-finite samples')
  if(!valid)flag('No finite samples')
  if(peak&&mute)flag('Long zero run')
  if(peak&&n>=8&&valid===n){
   if(peak>8*rms){
    // A high crest factor alone is common on a strong, well-sampled arrival.
    for(let k=0;k<n;k++){
     const v=Math.abs(a[k])
     if(v>8*rms&&v>4*Math.abs(a[k-1]??0)&&v>4*Math.abs(a[k+1]??0)){
      flag('Isolated amplitude spike')
      break
     }
    }
   }
   if(flat)flag('Constant amplitude run / possible clipping')
   if(Math.abs(sum/valid)>.5*rms)flag('Large DC component')
   if(this.prev&&this.prev.length===n&&n>=16){
    const corr=lag=>{
     let xy=0,xx=0,yy=0
     for(let k=4;k<n-4;k++){
      const x=a[k]-sum/n,y=this.prev[k+lag]-this.mean
      xy+=x*y;xx+=x*x;yy+=y*y
     }
     return xy/Math.sqrt(xx*yy)
    }
    if(a[0]===this.prev[0]&&a.every((x,k)=>x===this.prev[k]))flag('Identical samples to previous trace')
    const r=corr(0)
    if(r<-.8)flag('Possible polarity reversal vs previous')
    else if(r<.5)for(let k=1;k<=4;k++)if(Math.max(corr(k),corr(-k))>.9){flag('Possible shift vs previous');break}
   }
  }
  this.prev=valid===n&&peak?a:null;this.mean=sum/n
 }
 finish(){
  const median=arr=>{const sorted=arr.filter(x=>x>0).sort();return sorted[sorted.length>>1]}
  const low=.01*median(this.rms),high=8*median(this.peaks)
  for(let i=0;i<this.count;i++){
   if(this.rms[i]&&this.rms[i]<low)this.flag('Near-dead RMS',this.ids[i])
   if(this.full&&this.peaks[i]>high)this.flag('Peak > 8× median nonzero peak',this.ids[i])
  }
  if(!this.full)delete this.flags['Repeated inline / crossline']
  if(!this.data.bins&&this.bins.size===1&&this.bins.has('0,0')){
   delete this.flags['Repeated inline / crossline']
   this.unmapped=true
  }
  return this.flags
 }
}
function scanEntireFile(){
 let plan
 try{plan=readGridPlan('Entire file')}catch(e){return warn(e.message)}
 const started=performance.now()
 const original=D,input=regionSources.get(D),data=input?{...D,source:input.file,total:D.layout.dims[0]*D.layout.dims[1]}:D
 const review=new SurveyReview(data,data.total,true),job=input?new Worker('formats.js'):decodeJob()
 review.plan=plan
 panel('Full file QC','<p id=coverage></p><progress id=scanProgress style="width:100%"></progress><button id=cancelScan>Cancel scan</button>')
 const status=$('coverage'),bar=$('scanProgress')
 bar.max=data.total
 let done=false
 function finish(reason){
  if(done)return
  done=true;job.terminate();lab.removeEventListener('close',stop)
  if(!status.isConnected||D!==original)return
  const counts=review.count+' / '+data.total+' traces'
  status.textContent=(reason?'Incomplete · '+reason:'Complete')+' · '+counts
  $('cancelScan').remove()
  if(reason)return
  const flags=review.finish(),rows=Object.entries(flags)
  const elapsed=((performance.now()-started)/1000).toFixed(1)
  const format=data.format||(data.su?'Seismic Unix':data.shape?'NumPy':'SEG-Y rev '+data.rev)
  const info=[data.name,data.source.size+' bytes',new Date(data.source.lastModified).toISOString(),counts,format,plan?.summary(),review.coverage?.summary(),scopeNote(original,false),'Source order · original file · excludes edits',JSON.stringify(data.options||{}),data.shape?'Array axes':data.su&&!data.mapping?'No SU grid mapping':'Grid bytes '+JSON.stringify(data.mapping||[189,193]),review.unmapped?'No grid identifiers':'',review.valid+' finite samples',review.bad+' invalid samples','RMS '+(review.valid?Math.sqrt(review.energy/review.valid).toPrecision(6):'Unavailable')]
  const flagged=new Set()
  for(const [,ids] of rows)for(const id of ids)flagged.add(id)
  const number=x=>x.toLocaleString('en-US')
  const summary=`<h2>Full survey review</h2><p>${escapeText(data.name)} · ${escapeText(format)} · ${(data.source.size/1e9).toFixed(3)} GB</p>
   ${data.rev>=2?'<p>'+escapeText(layoutSummary(segyLayout(data)))+'</p>':''}
   <p><b>${number(flagged.size)} of ${number(review.count)} traces flagged</b> · ${elapsed} s · ${number(review.valid)} finite samples · ${number(review.bad)} invalid</p>
   ${plan?.render()||''}
   ${review.coverage?.render()||''}
   <table><tr><th>Screening check</th><th>Count</th><th>Share</th><th>First source IDs</th></tr>
   ${rows.map(([key,v])=>'<tr><td>'+key+'</td><td>'+number(v.length)+'</td><td>'+(100*v.length/review.count).toPrecision(3)+'%</td><td>'+v.slice(0,10).join(', ')+'</td></tr>').join('')}</table>
   <p>Counts overlap. Only triggered checks appear. Review findings against survey specifications before sign-off.</p>`
  const evidence='<h3>Scope and settings</h3><p>'+escapeText(info.filter(Boolean).join(' · '))+'</p><h3>Screening criteria</h3><p>'+criteria+'</p>'
  bar.insertAdjacentHTML('afterend',summary+'<details><summary>Scope and criteria</summary>'+evidence+'</details><details><summary>Client report details</summary><div class=row><label>Client <input id=fullClient></label><label>Project <input id=fullProject></label><label>Reviewer <input id=fullReviewer></label></div><textarea id=fullNotes placeholder="Review notes and agreed criteria" style="width:100%"></textarea></details><button id=fullCsv>All findings CSV</button><button class=primary id=fullHtml>Printable report</button>')
  if(plan){
   bar.insertAdjacentHTML('afterend','<button id=gridCsv>Grid findings CSV</button>')
   $('gridCsv').onclick=()=>plan.download()
  }
  $('fullCsv').onclick=()=>{
   const chunks=['Source,Completed,Total,Check,Trace ID,Criteria,Settings\n']
   const prefix=[csvText(data.name),review.count,data.total].join(',')+','
   chunks.push(prefix+'Completed,,'+csvText(criteria)+','+csvText(info.filter(Boolean).join(' · '))+'\n')
   for(const [key,ids] of rows){
    const line=prefix+csvText(key)+','
    for(let k=0;k<ids.length;k+=8192)chunks.push(ids.slice(k,k+8192).map(id=>line+id+',,\n').join(''))
   }
   download(new Blob(chunks,{type:'text/csv'}),'full-QC.csv')
  }
  $('fullHtml').onclick=()=>{
   const field=id=>escapeText($(id).value.trim()||'Not supplied')
   const doc=`<!doctype html><html lang=en><meta charset=utf-8><title>Full survey review</title>
    <style>@page{size:A4;margin:16mm}body{font:15px/1.5 system-ui;max-width:880px;margin:4% auto;padding:16px;color:#193849;overflow-wrap:anywhere}header{border-top:6px solid #087a76;padding-top:14px;color:#087a76;font-weight:bold}h2{font-size:28px;margin:12px 0}table{width:100%;border-collapse:collapse}td,th{padding:9px;border-bottom:1px solid #ccd8df;text-align:left}th{background:#edf6f6}tr{break-inside:avoid}h3{break-after:avoid}p{white-space:pre-wrap}footer{margin-top:32px;border-top:1px solid teal;padding-top:16px}@media print{body{font-size:10pt;margin:0;padding:0}}</style>
    <header>SEIS3D 4.64.0 · DELIVERY REVIEW · ${new Date().toISOString().slice(0,10)} UTC</header>
    <p>Client  ${field('fullClient')}   /   Project  ${field('fullProject')}   /   Reviewer  ${field('fullReviewer')}</p>
    ${summary}${amplitudePlot(review.count,i=>review.rms[i],'Source order')}${evidence}<h3>Review notes and agreed criteria</h3><p>${field('fullNotes')}</p>
    <footer>Reviewer sign-off _______________________   Date ______________</footer></html>`
   download(new Blob([doc],{type:'text/html'}),'full-QC.html')
  }
 }
 const stop=()=>finish('Cancelled')
 lab.addEventListener('close',stop)
 $('cancelScan').onclick=stop
 job.onerror=e=>finish(e.message||'Reader failed')
 job.onmessage=async({data:d})=>{
  if(done||d.preview||'progress' in d)return
  if(d.error)return finish(d.error)
  try{
   if(input){
    d.offset=d.layout.y*d.layout.dims[1]+d.layout.x
    d.total=d.layout.dims[0]*d.layout.dims[1]
    if(d.n!==data.n||d.dt!==data.dt||d.startMs!==data.startMs||d.depthStep!==data.depthStep)throw Error('Sample axes differ across regions')
   }
   if(d.offset!==review.count||d.total!==data.total||!d.count)throw Error('Window mismatch')
   for(let j=0;j<d.count;j++){
    if(done)return
    review.add(d,j,d.offset+j+1)
    if(j%Math.max(1,Math.min(8192,Math.floor(500000/d.n)))===0){
     bar.value=review.count;status.textContent='Reviewing '+review.count+' / '+data.total
     await new Promise(resolve=>setTimeout(resolve,0))
    }
   }
   bar.value=review.count
   if(review.count===data.total)finish('')
   else next()
  }catch(e){finish(e.message)}
 }
 function next(){
  if(!input)return job.postMessage({f:data.source,offset:review.count,options:data.options})
  const [ny,nx,n]=data.layout.dims,limit=Math.min(300000,Math.floor(192000000/(4*n+260)))
  const y=Math.floor(review.count/nx),x=review.count%nx
  const h=Math.min(ny-y,Math.max(1,Math.floor(limit/nx))),w=Math.min(nx-x,limit)
  job.postMessage({...input,selected:[y,x,h,w]})
 }
 next()
}

// Gate measurements use original samples. Keep selection indices separate from source IDs.
function gateMap(metrics,flagged){
 const grid=volume,cols=Math.min(900,grid?X.length:pool.length),rows=grid?Math.min(420,Y.length):1
 const result=$('gateResult')
 result.insertAdjacentHTML('beforeend',`<h3>Gate attribute map</h3>
 <label>Display ${choice('gateMetric',['RMS','Absolute peak','Crest factor','Finite sample count'])}</label>
 <p>${grid?'Observed grid indices · crossline '+X[0]+' → '+X.at(-1)+' · inline '+Y[0]+' ↓ '+Y.at(-1):'Selection order → 1 to '+pool.length} · Original samples</p>
 <canvas id=gateMap width=900 height=${grid?420:85} style="cursor:crosshair" aria-label="Gate measurements"></canvas>
 <small id=gateScale></small><p id=gateReadout aria-live=polite></p>
 <button id=gateTrace disabled>Inspect original trace</button>`)
 const canvas=$('gateMap'),ctx=canvas.getContext('2d'),select=$('gateMetric')
 const exceptions=new Set(flagged),cells=new Int32Array(rows*cols)
 const ix=grid&&new Map(X.map((v,i)=>[v,i])),iy=grid&&new Map(Y.map((v,i)=>[v,i]))
 const value=i=>{
  const p=i*5,rms=metrics[p+2]
  if(select.selectedIndex===3)return metrics[p]
  if(!metrics[p])return NaN
  return select.selectedIndex===0?rms:select.selectedIndex===1?metrics[p+3]:rms?metrics[p+3]/rms:NaN
 }
 let selected=-1
 function draw(){
  selected=-1
  $('gateTrace').disabled=true
  $('gateReadout').textContent='Click a cell to identify its source trace.'
  cells.fill(-1)
  let max=0
  pool.forEach((j,i)=>{
   const x=grid?ix.get(val(j,21))/X.length:i/pool.length
   const y=grid?iy.get(val(j,20))/Y.length:0
   const pos=Math.floor(y*rows)*cols+Math.floor(x*cols),prev=cells[pos]
   const v=value(i)
   if(Number.isFinite(v))max=Math.max(max,v)
   if(prev<0||!Number.isFinite(value(prev))||v>value(prev))cells[pos]=i
  })
  ctx.fillStyle='#111a23';ctx.fillRect(0,0,canvas.width,canvas.height)
  cells.forEach((i,k)=>{
   if(i<0)return
   const x=k%cols,y=Math.floor(k/cols),v=value(i),f=v/(max||1)
   ctx.fillStyle=Number.isFinite(v)?'hsl('+(213-175*f)+' 82% '+(32+32*f)+'%)':'#d276ac'
   const left=Math.floor(x*canvas.width/cols),top=Math.floor(y*canvas.height/rows)
   ctx.fillRect(left,top,Math.floor((x+1)*canvas.width/cols)-left,Math.floor((y+1)*canvas.height/rows)-top)
  })
  $('gateScale').textContent='Blue 0 → gold '+numberText(max)+' · pink undefined · dark unselected or absent · shared cells show the highest finite value.'
 }
 select.oninput=e=>e.stopPropagation()
 select.onchange=draw
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect()
  const bin=(pixel,size,count)=>Math.ceil((Math.floor(pixel)+1)*count/size)-1
  const x=bin((e.clientX-r.left)*canvas.width/r.width,canvas.width,cols)
  const y=bin((e.clientY-r.top)*canvas.height/r.height,canvas.height,rows)
  selected=cells[y*cols+x]
  $('gateTrace').disabled=!(selected>=0)
  if(!(selected>=0)){$('gateReadout').textContent='No selected trace here.';return}
  const j=pool[selected]
  $('gateReadout').textContent='Source trace '+sourceId(j)+(grid?' · IL '+val(j,20)+' · XL '+val(j,21):'')+
   ' · '+select.selectedOptions[0].text+' '+numberText(value(selected))+(exceptions.has(j)?' · Gate exception':'')
 }
 $('gateTrace').onclick=()=>{
  if(!(selected>=0))return
  trace=pool[selected]
  if(processed)toggleProcess()
  closeLab();switchTab(5)
 }
 draw()
}

function gateSettings(){
 const start=num('gateA'),end=num('gateB')
 if(!$('gateA').value||!$('gateB').value||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>=D.n||start>end){
  warn('Invalid inclusive sample range');return
 }
 const limit=id=>$(id).value===''?null:num(id)
 const low=limit('minGate'),high=limit('maxGate')
 if(['minGate','maxGate'].some(id=>!$(id).validity.valid||num(id)<0)||high!=null&&low!=null&&low>high){
  warn('Choose nonnegative RMS limits in ascending order');return
 }
 return {start,end,low,high}
}
function scanOriginalGate(){
 const settings=gateSettings()
 if(!settings)return
 const {start:a,end:b,low,high}=settings,original=D
 const {source,total,n,start,stride,options}=D
 if(total>3000000)return warn('Gate scan supports up to 3 million traces.')
 const job=decodeJob(),result=$('gateResult')
 warn('')
 result.innerHTML='<div class=row><progress id=gateBar max=100></progress><button id=stopGate>Cancel gate scan</button></div><output role=status id=gateState>Reading original file…</output>'
 const status=$('gateState'),bar=$('gateBar')
 const controls=[...lab.querySelectorAll('button:enabled:not(.close):not(#stopGate),input:enabled,select:enabled')]
 controls.forEach(el=>el.disabled=true)
 $('stopGate').focus()
 let done=false
 function active(){return !done&&lab.open&&status.isConnected&&original===D}
 function stop(){
  done=true;job.terminate()
  lab.removeEventListener('close',closed)
  controls.forEach(el=>el.disabled=false)
 }
 function closed(){if(!active())stop()}
 function fail(reason){
  if(active())result.textContent='Incomplete · '+reason
  stop()
 }
 lab.addEventListener('close',closed)
 $('stopGate').onclick=()=>fail('Cancelled. Selection unchanged.')
 job.onerror=e=>fail(e.message||'Gate scan failed')
 job.onmessage=({data:d})=>{
  if(!active())return stop()
  if(d.error)return fail(d.error)
  if('progress' in d){
   bar.value=d.progress;status.textContent='Original file · '+d.progress+'%';return
  }
  stop()
  const {gateRms:rms,gateValid:valid,gateEnergy,gateSamples}=d
  const classify=i=>!valid[i]?'Empty':low!=null&&rms[i]<low?'Below':high!=null&&rms[i]>high?'Above':'Within'
  const counts={Below:0,Above:0,Empty:0,Within:0},first=[]
  let zero=0
  for(let i=0;i<total;i++){
   const label=classify(i)
   counts[label]++
   if(rms[i]===0)zero++
   if(label!=='Within'&&first.length<10)first.push(i+1)
  }
  const overall=gateSamples?Math.sqrt(gateEnergy/gateSamples):null
  const fmt=x=>x.toLocaleString('en-US')
  result.innerHTML=`<h3>Original file · samples ${a}–${b}</h3>
   <p>${fmt(total)} traces · RMS ${overall==null?'unavailable':overall.toPrecision(7)} · limits ${low??'open'} to ${high??'open'}<br>
   ${fmt(gateSamples)} finite samples · ${fmt(total*(b-a+1)-gateSamples)} omitted · ${fmt(zero)} zero RMS · ${fmt(d.conflicts)} header length conflicts</p>
   <table><tr>${Object.keys(counts).map(k=>'<th>'+k+'</th>').join('')}</tr>
   <tr>${Object.values(counts).map(v=>'<td>'+fmt(v)+'</td>').join('')}</tr></table>
   <p>First exception IDs · ${first.join(', ')||'none'}</p>
   <div class=row><button id=originalGateCsv>All trace RMS CSV</button></div>
   <small>Original file order. Excludes edits, filters and planned grid. Zero RMS can overlap limit counts.</small>`
  result.scrollIntoView({block:'nearest'})
  $('originalGateCsv').onclick=async e=>{
   const button=e.currentTarget
   button.disabled=true
   const chunks=['Source trace,First sample,Last sample,Finite,Omitted,RMS,Minimum RMS,Maximum RMS,Status,File RMS,Source\n']
   const filename=csvText(source.name)
   for(let i=0;i<total;){
    if(!button.isConnected||!lab.open||D!==original)return
    let part=''
    const end=Math.min(i+8192,total)
    for(;i<end;i++)part+=[i+1,a,b,valid[i],b-a+1-valid[i],valid[i]?rms[i]:'',low,high,classify(i),overall,filename].join(',')+'\n'
    chunks.push(new Blob([part]))
    button.textContent='Preparing CSV · '+Math.floor(100*i/total)+'%'
    await new Promise(resolve=>setTimeout(resolve,0))
   }
   if(button.isConnected&&lab.open&&D===original)download(new Blob(chunks,{type:'text/csv'}),'original-gate-rms.csv')
   button.disabled=false;button.textContent='All trace RMS CSV'
  }
 }
 job.postMessage({f:source,options,overlay:true,gate:{a,b,n,total,start,stride}})
}

function reviewGate(){
 const area=$('extraStats')
 if($('planY'))return $('planY').focus()
 area.innerHTML='<h3>Sample gate</h3><div class=fields>'+input('gateA','First sample',0,1)+input('gateB','Last sample',D.n-1,1)+
  input('minGate','Minimum RMS','','any')+input('maxGate','Maximum RMS','','any')+'</div><small>Zero-based samples and inclusive RMS limits. Non-finite samples are omitted. Empty gates are flagged. Scan entire file uses all samples without these limits.</small>'+
  '<h3>Planned grid (optional)</h3><p>Enter first, last and positive step, separated by commas. Measure checks the selection. Scan entire file uses the same grid across all original records. Array axes without annotations use index positions.</p><div class=fields><label>Inline <input id=planY placeholder="100,200,2"></label> <label>Crossline <input id=planX placeholder="10,50,1"></label></div> <details id=boundaryTools><summary>Boundary and exclusions · optional CSV</summary>' +boundaryControls()+'<input id=boundaryFile type=file accept=".csv,.txt"><textarea id=boundaryText aria-label="Boundary vertices" style="width:100%;font:13px monospace" rows=6 placeholder="ring,inline,crossline&#10;boundary,100,900&#10;boundary,200,900&#10;boundary,150,1100"></textarea><button id=clearBoundary>Clear boundary</button></details><button id=checkGate>Measure selection</button>'+(D.source&&isWindow()||regionSources.has(D)?'<button class=primary id=scanPlan>Scan entire file</button>':'')+'<div id=gateResult></div>'
 if($('scanPlan'))$('scanPlan').onclick=scanEntireFile
 if(D.source&&isWindow()&&!D.variable){
  $('checkGate').insertAdjacentHTML('afterend',' <button id=scanGate>Scan gate across file</button> ')
  $('scanGate').onclick=scanOriginalGate
 }
 setupBoundaryControls()
 const file=$('boundaryFile'),text=$('boundaryText')
 file.onchange=async()=>{
  const f=file.files[0]
  if(!f)return
  text.value='';text.disabled=true;delete text.dataset.invalid
  try{
   if(f.size>1000000)throw Error('Boundary CSV must be under 1 MB.')
   const body=await f.text()
   if(file.files[0]!==f)return
   text.value=body
   if(!body.trim())throw Error('Empty boundary file. Replace or clear it before scanning.')
   parseBoundary(body,$('vertexMode').value)
   warn('')
  }catch(e){if(file.files[0]===f){text.dataset.invalid=e.message;warn(e.message)}}
  finally{if(file.files[0]===f){text.disabled=false;file.value=''}}
 }
 $('vertexMode').addEventListener('change',()=>{if(text.value.trim())delete text.dataset.invalid})
 text.oninput=()=>{delete text.dataset.invalid}
 $('clearBoundary').onclick=()=>{
  file.value='';text.disabled=false;text.value='';text.dispatchEvent(new Event('input',{bubbles:true}));warn('')
 }
 area.oninput=()=>{warn('');selectionGrid=null;extraEvidence={};$('gateResult').innerHTML=''}
 $('checkGate').onclick=()=>{
  let plan
  try{plan=readGridPlan('Selected traces')}catch(e){return warn(e.message)}
  const settings=gateSettings()
  if(!settings)return
  const {start,end,low,high}=settings
  let sum=0,count=0
  const flagged=[],metrics=new Float64Array(pool.length*5)
  pool.forEach((j,i)=>{
   let total=0,sq=0,valid=0,peak=0,peakAt=-1
   for(let k=start;k<=end;k++){
    const v=D.values[j*D.n+k]
    if(!Number.isFinite(v))continue
    total+=v;sq+=v*v;valid++
    if(peakAt<0||Math.abs(v)>peak){peak=Math.abs(v);peakAt=k}
   }
   sum+=sq;count+=valid
   const rms=valid?Math.sqrt(sq/valid):NaN
   if(!valid||low!=null&&rms<low||high!=null&&rms>high)flagged.push(j)
   metrics.set([valid,total/valid,rms,peak,peakAt],5*i)
  })
  const result={'Sample gate (zero-based)':start+'–'+end,'Finite samples in gate':count,'Gate RMS':count?Math.sqrt(sum/count).toPrecision(6):'Unavailable',
   'Gate RMS limits (inclusive)':(low??'open')+' to '+(high??'open'),'Outside limits or no finite data':flagged.length}
  if(plan){
   for(const j of pool)plan.add(val(j,20),val(j,21),sourceId(j))
   Object.assign(result,plan.stats())
  }
  selectionGrid=plan
  extraEvidence=result
  warn('')
  $('gateResult').textContent=Object.entries(result).slice(0,5).map(pair=>pair.join(' ')).join(' · ')
  $('gateResult').insertAdjacentHTML('beforeend','<div class=row><button id=inspectGate '+(flagged.length?'':'disabled')+'>Inspect exceptions</button><button id=gateCsv>Trace attributes CSV</button></div>')
  gateMap(metrics,flagged)
  $('inspectGate').onclick=()=>usePool(flagged)
  $('gateCsv').onclick=()=>{
   const exceptions=new Set(flagged)
   const rows=['Source trace,Inline,Crossline,First sample,Last sample,Finite,Mean,RMS,Absolute peak,Peak sample,Crest factor,Minimum RMS,Maximum RMS,Status,Source']
   pool.forEach((j,i)=>{
    const [valid,mean,rms,peak,at]=metrics.subarray(5*i,5*i+5)
    const status=!valid?'No finite data':exceptions.has(j)?'Outside limits':'Within limits'
    const axes=D.su&&!D.mapping?['','']:[val(j,20),val(j,21)]
    rows.push([sourceId(j),...axes,start,end,valid,valid?mean:'',valid?rms:'',valid?peak:'',valid?at:'',rms?peak/rms:'',low,high,status,csvText(D.name)].join(','))
   })
   download(new Blob([rows.join('\n')],{type:'text/csv'}),'trace-attributes.csv')
  }
  if(plan){
   $('gateResult').insertAdjacentHTML('beforeend',plan.render()+'<button id=gridCsv>Grid findings CSV</button>')
   $('gridCsv').onclick=()=>plan.download()
  }
 }
}

// Group by field record and inspect channel numbers independently of file order.
function shotSummary(){
 measure()
 const records=new Map()
 for(const j of pool){
  const shot=traceShotKey(j),channel=val(j,2),offset=val(j,5)
  if(!records.has(shot))records.set(shot,{shot,ids:[],channels:new Set(),missing:0,duplicates:0,lo:Infinity,hi:-Infinity,near:Infinity,far:-Infinity,energy:0,valid:0,dead:0})
  const r=records.get(shot)
  r.ids.push(j)
  if(channel<=0)r.missing++
  else{
   if(r.channels.has(channel))r.duplicates++
   r.channels.add(channel)
   r.lo=Math.min(r.lo,channel);r.hi=Math.max(r.hi,channel)
  }
  r.near=Math.min(r.near,offset);r.far=Math.max(r.far,offset)
  const valid=(D.variable?val(j,16)||D.binaryN||D.n:D.n)-stats[j*4+3]
  if(valid>0){r.energy+=stats[j*4]**2*valid;r.valid+=valid}
  r.dead+=stats[j*4+2]
 }
 return Array.from(records.values(),r=>({ids:r.ids,values:[r.shot,r.ids.length,r.channels.size?r.lo:'',r.channels.size?r.hi:'',
  r.channels.size?r.hi-r.lo+1-r.channels.size:'',r.missing,r.duplicates,r.near,r.far,r.dead,r.valid?Number(Math.sqrt(r.energy/r.valid).toPrecision(6)):'']}))
}
function shotLabels(){return [shotLineByte()?'Line / shot':'Shot','Traces','First channel','Last channel','Gaps','Unset / invalid','Repeats','Min offset','Max offset','Dead','RMS']}
function shotTable(rows,interactive=false,first=0){
 const visible=rows.slice(first,first+(interactive?50:20))
 return '<table style="font-size:11px;width:100%"><tr>'+shotLabels().map(k=>'<th>'+k+'</th>').join('')+'</tr>'+visible.map((r,i)=>'<tr>'+r.values.map((v,k)=>'<td>'+(interactive&&!k?'<button data-shot="'+(first+i)+'">'+v+'</button>':v)+'</td>').join('')+'</tr>').join('')+'</table>'
}
const shotNote='Selected traces only. Gaps count missing integers between the first and last positive channel numbers. Repeats count extra records. Offsets are signed header values. RMS uses original finite samples.'
function shotReview(){
 const rows=shotSummary()
 panel('Shot gather QC',`<p>${escapeText(D.name)} · ${rows.length} shot groups · ${pool.length} selected traces</p><p>${shotNote}</p>
 <div class=row><button id=prevShots>Previous</button><span id=shotPage></span><button id=nextShots>Next</button><button class=primary id=saveShots>Shot CSV</button></div>
 <div id=shotRows style="overflow:auto"></div><p>Select a shot ID to view its selected traces in section order.</p>`)
 let first=0
 function show(){
  $('shotRows').innerHTML=shotTable(rows,true,first)
  $('shotPage').textContent=(first+1)+'–'+Math.min(first+50,rows.length)+' of '+rows.length
  $('prevShots').disabled=first===0
  $('nextShots').disabled=first+50>=rows.length
 }
 $('prevShots').onclick=()=>{first-=50;show()}
 $('nextShots').onclick=()=>{first+=50;show()}
 $('saveShots').onclick=()=>{
  const byte=shotLineByte()
  const lines=[(byte?'Line byte,Line,':'')+shotLabels().map((label,i)=>i?label:'Shot').join(',')+',Source,Source trace IDs']
  for(const r of rows)lines.push([...(byte?[byte,raw(r.ids[0],byte),val(r.ids[0],1),...r.values.slice(1)]:r.values),csvText(D.name),csvText(compactIds(r.ids.map(sourceId)))].join(','))
  download(new Blob([lines.join('\n')],{type:'text/csv'}),'Shot-QC.csv')
 }
 $('shotRows').onclick=e=>{
  const button=e.target.closest('button[data-shot]')
  if(!button)return
  const ids=rows[Number(button.dataset.shot)].ids
  const j=ids[0],byte=shotLineByte()
  linkTrace(j)
  usePool(ids,gatherLabel({word:8,id:val(j,1),line:byte?{word:byte-1,id:raw(j,byte)}:null}))
  if(tab!==1){sectionType=3;switchTab(1)}
 }
 show()
}

// Count full-resolution samples, not brick visits. A brick may cross scan windows.
class ZgyCoverage{
 constructor(data,full){
  const [ny,nx]=full?data.layout.dims:data.shape
  this.ny=ny;this.nx=nx
  this.w=Math.min(nx,560);this.h=Math.min(ny,240)
  this.cells=new Uint8Array(this.w*this.h)
  this.counts=[0,0,0,0,0,0]
  this.absent=0;this.invalid=0;this.finite=0
  this.known=Array.isArray(data.absentSamples)||full
  this.labels=['Outside selection','Live','All zero','Stored invalid','Partial storage','No storage']
  this.colors=['#cbd5df','#107c75','#4667bd','#8c3d9e','#e69530','#bd3249']
 }
 add(d,j,id,full,valid,peak){
  const absent=d.absentSamples?.[j]||0
  const invalid=d.n-valid-absent
  this.absent+=absent;this.invalid+=invalid;this.finite+=valid
  const state=absent===d.n?5:absent?4:invalid?3:!peak?2:1
  this.counts[state]++
  const index=full?id-1:j
  const x=Math.floor(index%this.nx*this.w/this.nx)
  const y=Math.floor(Math.floor(index/this.nx)*this.h/this.ny)
  const pos=y*this.w+x
  this.cells[pos]=Math.max(state,this.cells[pos])
 }
 summary(){
  if(!this.known)return 'Storage history unavailable in this cache. Reopen the original ZGY.'
  return this.finite+' finite samples · '+this.absent+' unstored samples · '+this.invalid+' stored non-finite samples'
 }
 render(){
  if(!this.known)return '<p>'+this.summary()+'</p>'
  const canvas=document.createElement('canvas')
  canvas.width=this.w;canvas.height=this.h
  const g=canvas.getContext('2d')
  const pixels=g.createImageData(this.w,this.h)
  const palette=this.colors.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).concat(255))
  this.cells.forEach((v,i)=>pixels.data.set(palette[v],i*4))
  g.putImageData(pixels,0,0)
  // Outline rare categories without changing their actual footprint or counts.
  const markers=[]
  this.cells.forEach((state,i)=>{
   if(state<2||this.counts[state]>8)return
   const x=100*(i%this.w+.5)/this.w,y=100*(Math.floor(i/this.w)+.5)/this.h
   markers.push(`<span style="position:absolute;left:${x}%;top:${y}%;width:11px;height:11px;border:2px solid white;box-shadow:0 0 0 2px ${this.colors[state]};border-radius:50%;transform:translate(-50%,-50%)"></span>`)
  })
  const legend=this.labels.map((s,i)=>'<span style="white-space:nowrap"><b style="color:'+this.colors[i]+'">■</b> '+s+' '+(i?this.counts[i].toLocaleString('en-US'):(this.nx*this.ny-this.counts.reduce((a,b)=>a+b,0)).toLocaleString('en-US'))+'</span>').join(' &nbsp; ')
  return `<section style="break-inside:avoid"><h3>ZGY trace coverage</h3><p>${this.summary()}</p>
  <div style="position:relative;margin:10px"><img alt="Trace coverage in file order" style="display:block;width:100%;height:160px;image-rendering:pixelated" src="${canvas.toDataURL()}" >${markers.join('')}</div>
  <p>${legend}</p><small>${markers.length?'Rings highlight rare categories. ':''}File order · inline rows ↓ · crossline columns → · ${this.ny} × ${this.nx} bins. Later legend categories take priority in shared pixels. Unstored samples may be intentional survey gaps. Check the planned footprint.</small></section>`
 }
}

// Sparse bin keys avoid allocating the entire rectangular survey in memory.
class PlannedGrid{
 constructor(axes,scope,boundary){
  this.axes=axes
  this.scope=scope
  this.name=D.name
  const [ny,nx]=axes.map(([a,b,s])=>(b-a)/s+1)
  this.ny=ny;this.nx=nx
  this.mask=boundary?planMask(this,boundary):null
  this.total=this.mask?.total??nx*ny
  this.expected=this.mask?.expected||[ny,nx]
  this.excluded=[]
  this.keys=new Set()
  this.repeat=new Set()
  this.outside=[]
  this.lines=[new Set(),new Set()]
 }
 required(i,j){return !this.mask||(i?this.mask.columns[j]>0:this.mask.rows[j].length>0)}
 add(il,xl,id){
  const [[y0,,dy],[x0,,dx]]=this.axes
  const y=(il-y0)/dy,x=(xl-x0)/dx
  if(!Number.isInteger(y)||!Number.isInteger(x)||y<0||x<0||y>=this.ny||x>=this.nx){
   this.outside.push([id,il,xl])
   return false
  }
  if(this.mask&&!this.mask.rows[y].some(([a,b])=>a<=x&&x<=b)){
   this.excluded.push([id,il,xl])
   return false
  }
  const key=y*this.nx+x
  if(this.keys.has(key))this.repeat.add(key)
  this.keys.add(key)
  this.lines[0].add(y);this.lines[1].add(x)
  return true
 }
 stats(){
  return {'Plan IL / XL':this.axes.join(' / '),'Planned bins':this.total,'Occupied bins':this.keys.size,
   'Missing planned bins':this.total-this.keys.size,'Missing inlines':this.expected[0]-this.lines[0].size,
   'Missing crosslines':this.expected[1]-this.lines[1].size,'Repeated bins':this.repeat.size,'Off-grid traces':this.outside.length,...(this.mask?{'Excluded positions':this.ny*this.nx-this.total,'Traces outside footprint':this.excluded.length}:{})}
 }
 summary(){return (this.mask?.registration?this.mask.registration+' · ':'')+Object.entries(this.stats()).map(row=>row.join(' ')).join(' · ')}
 render(){
  const canvas=document.createElement('canvas'),w=canvas.width=Math.min(this.nx,600),h=canvas.height=Math.min(this.ny,240)
  const ctx=canvas.getContext('2d'),hits=new Uint32Array(w*h),repeated=new Uint8Array(w*h)
  for(const key of this.keys){
   const pos=Math.floor(Math.floor(key/this.nx)*h/this.ny)*w+Math.floor(key%this.nx*w/this.nx)
   hits[pos]++
   if(this.repeat.has(key))repeated[pos]=1
  }
  const image=ctx.createImageData(w,h)
  const planned=new Float64Array(w*h)
  if(this.mask)for(let y=0;y<this.ny;y++){
   const base=Math.floor(y*h/this.ny)*w
   for(const [a,b] of this.mask.rows[y]){
    for(let x=Math.floor(a*w/this.nx);x<=Math.floor(b*w/this.nx);x++){
     planned[base+x]+=Math.min(b+1,Math.ceil((x+1)*this.nx/w))-Math.max(a,Math.ceil(x*this.nx/w))
    }
   }
  }
  const span=(i,n,size)=>Math.ceil((i+1)*n/size)-Math.ceil(i*n/size)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const p=y*w+x
   const expected=this.mask?planned[p]:span(x,this.nx,w)*span(y,this.ny,h)
   image.data.set(!expected?[180,192,206,255]:hits[p]<expected?[194,51,74,255]:repeated[p]?[230,149,48,255]:[17,127,118,255],4*p)
  }
  ctx.putImageData(image,0,0)
  const n=this.total
  const absent=i=>{
   const [a,b,s]=this.axes[i],ids=[]
   for(let j=0;a+j*s<=b&&ids.length<10;j++)if(this.required(i,j)&&!this.lines[i].has(j))ids.push(a+j*s)
   return ids.join(', ')||'None'
  }
  const footprint=this.mask?`<p><b style="color:#b4c0ce">■</b> Outside footprint · ${(this.nx*this.ny-n).toLocaleString('en-US')} positions excluded · ${this.excluded.length.toLocaleString('en-US')} delivered traces outside footprint</p>
  ${this.mask.registration?'<p><b>Coordinate conversion</b><br>'+escapeText(this.mask.registration)+'</p>':''}
  <details><summary>Boundary vertices · inline, crossline</summary>${Array.from(this.mask.rings,([name,pts])=>'<p>'+escapeText(name)+' · '+pts.map(p=>p.join(', ')).join(' / ')+'</p>').join('')}</details>`:''
  return `<section style="break-inside:avoid"><h3>Planned grid · ${this.scope}</h3>
   <p><b>${this.keys.size.toLocaleString('en-US')} of ${n.toLocaleString('en-US')} bins occupied</b> · ${(n-this.keys.size).toLocaleString('en-US')} missing · ${this.repeat.size} repeated · ${this.outside.length} off-grid trace${this.outside.length===1?'':'s'}</p>
   <p>Inline ↓ ${this.axes[0].join(' / ')} &nbsp; Crossline → ${this.axes[1].join(' / ')} · first / last / step</p>
   <img alt="Planned bin occupancy" src="${canvas.toDataURL()}" style="width:100%;height:230px;image-rendering:pixelated">
   <p><b style="color:#138f83">■</b> Occupied &nbsp; <b style="color:#cb3a53">■</b> Missing &nbsp; <b style="color:#e69530">■</b> Repeated</p>
   ${footprint}<p>Missing inlines (${this.expected[0]-this.lines[0].size}) · ${absent(0)}<br>Missing crosslines (${this.expected[1]-this.lines[1].size}) · ${absent(1)}</p>
   <small>First ten absent IDs per axis. Missing bins take priority in shared pixels. This checks grid positions only. Repeats can be expected for gathers. Outer edges are included and exclusion edges removed. Verify the planned footprint.</small></section>`
 }
 download(){
  const [[y0,,dy],[x0,,dx]]=this.axes
  const parts=['Source,Scope,Planned inline start,Planned inline end,Inline step,Planned crossline start,Planned crossline end,Planned crossline step,Finding,Inline,First crossline,Last crossline,Crossline step,Source trace ID,Count,Input X or longitude,Input Y or latitude\n']
  const prefix=[csvText(this.name),this.scope,...this.axes.flat()].join(',')+','
  let chunk=''
  function emit(values){
   chunk+=prefix+values.join(',')+(values.length===7?',,':'')+'\n'
   if(chunk.length>262144){parts.push(chunk);chunk=''}
  }
  emit(['Planned bins','',x0,this.axes[1][1],dx,'',this.total])
  if(this.mask?.registration)emit([csvText('Registration '+this.mask.registration),'','','','','',''])
  if(this.mask)for(const [name,points] of this.mask.rings)points.forEach(([il,xl],index)=>{
   const original=this.mask.original?.get(name)[index]||['','']
   emit(['Vertex '+name,il,xl,'','','','',...original])
  })
  for(const [name,count] of Object.entries(this.stats()).slice(2))emit([name,'','','','','',count])
  for(let x=0;x<this.nx;x++)if(this.required(1,x)&&!this.lines[1].has(x))emit(['Missing crossline','',x0+x*dx,x0+x*dx,dx,'',1])
  const sorted=Array.from(this.keys).sort((a,b)=>a-b)
  let i=0
  for(let y=0;y<this.ny;y++){
   const il=y0+dy*y,base=y*this.nx
   if(!this.required(0,y))continue
   if(!this.lines[0].has(y))emit(['Missing inline',il,'','','','',1])
   const gap=(a,b)=>emit(['Missing range',il,x0+a*dx,x0+b*dx,dx,'',b-a+1])
   for(const [a,b] of this.mask?.rows[y]||[[0,this.nx-1]]){
    let first=a
    while(i<sorted.length&&sorted[i]<=base+b){
     const key=sorted[i++],x=key-base
     if(first<x)gap(first,x-1)
     if(this.repeat.has(key))emit(['Repeated bin',il,x0+x*dx,x0+x*dx,dx,'',1])
     first=x+1
    }
    if(first<=b)gap(first,b)
   }
  }
  for(const [id,y,x] of this.excluded)emit(['Outside footprint',y,x,x,'',id,1])
  for(const [id,y,x] of this.outside)emit(['Off-grid trace',y,x,x,'',id,1])
  download(new Blob([...parts,chunk],{type:'text/csv'}),'Grid-QC.csv')
 }
}
function readGridPlan(scope){
 const inputs=[$('planY'),$('planX')]
 const text=$('boundaryText')
 if(text?.disabled)throw Error('Wait for the boundary file to finish loading.')
 if(text?.dataset.invalid)throw Error(text.dataset.invalid)
 const boundary=text?.value.trim()||''
 if(!boundary&&!inputs.some(el=>el?.value.trim()))return null
 if(D.su&&!D.mapping)throw Error('Confirm SU inline and crossline byte positions in Survey scan first.')
 const axes=inputs.map(el=>{
  const parts=el.value.split(','),[a,b,s]=parts.map(Number)
  if(parts.length!==3||parts.some(x=>!x.trim()||!Number.isSafeInteger(+x))||s<=0||a>b||!Number.isSafeInteger(b-a)||(b-a)%s||(b-a)/s>1000000)
   throw Error('Enter both integer ranges with a positive step that divides the span, up to one million steps per axis.')
  return [a,b,s]
 })
 return new PlannedGrid(axes,scope,boundary)
}

function parseBoundary(text,mode='grid'){
 const rings=new Map()
 const rows=text.trim().split(/\r?\n/)
 const header={grid:'ring,inline,crossline',geo:'ring,longitude,latitude',xy:'ring,x,y',utm:'ring,x,y'}[mode]
 if(/^ring,/i.test(rows[0].replace(/\s/g,''))){
  if(rows[0].replace(/\s/g,'').toLowerCase()!==header)throw Error('Coordinate mode requires CSV header '+header)
  rows.shift()
 }
 for(const row of rows){
  if(!row.trim())continue
  const parts=row.split(',').map(s=>s.trim())
  const name=parts[0].toLowerCase()
  if(parts.length!==3||!/^(boundary|exclude[1-9]\d*)$/.test(name)||!parts.slice(1).every(v=>/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v)&&Math.abs(Number(v))<=1e10))
   throw Error('Use one row per vertex, for example boundary,100,900 or exclude1,150,975.')
  if(!rings.has(name))rings.set(name,[])
  rings.get(name).push(parts.slice(1).map(Number))
 }
 if(!rings.size)throw Error('Enter vertices or clear the boundary input.')
 const turn=([y,x],[v,u],[b,a])=>(u-x)*(b-y)-(v-y)*(a-x)
 const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
 const overlap=(a,b,c,d)=>Math.max(Math.min(a,b),Math.min(c,d))<=Math.min(Math.max(a,b),Math.max(c,d))
 for(const [name,points] of rings){
  if(points.length>1&&same(points[0],points.at(-1)))points.pop()
  const n=points.length
  if(n<3||n>2000)throw Error(name+' requires 3 to 2,000 vertices.')
  for(let i=0;i<n;i++){
   const a=points[i],b=points[(i+1)%n],next=points[(i+2)%n]
   if(same(a,b)||(!turn(a,b,next)&&(a[0]-b[0])*(next[0]-b[0])+(a[1]-b[1])*(next[1]-b[1])>0))
    throw Error(name+' contains a zero-length or doubled-back edge.')
   for(let j=i+2;j<n;j++){
    if(i===0&&j===n-1)continue
    const c=points[j],d=points[(j+1)%n]
    if(overlap(a[0],b[0],c[0],d[0])&&overlap(a[1],b[1],c[1],d[1])&&
       turn(a,b,c)*turn(a,b,d)<=0&&turn(c,d,a)*turn(c,d,b)<=0)
     throw Error(name+' crosses or touches itself. Check vertex order.')
   }
  }
 }
 return rings
}

// Inclusive integer spans. Explicit edge spans retain horizontal edges and tips.
function polygonRow(points,y,nx){
 const spans=[],cuts=[]
 const add=(a,b)=>{
  const lo=Math.max(0,Math.ceil(Math.min(a,b)-1e-8))
  const hi=Math.min(nx-1,Math.floor(Math.max(a,b)+1e-8))
  if(lo<=hi)spans.push([lo,hi])
 }
 for(let i=0;i<points.length;i++){
  const [v,x]=points[i],[w,z]=points[(i+1)%points.length]
  if(v===y)add(x,x)
  if(v===w){if(v===y)add(x,z);continue}
  if((v>y)!==(w>y))cuts.push(x+(y-v)*(z-x)/(w-v))
 }
 cuts.sort((a,b)=>a-b)
 for(let i=0;i<cuts.length;i+=2)add(cuts[i],cuts[i+1])
 return spans.sort((a,b)=>a[0]-b[0]).reduce((out,[a,b])=>{
  const last=out.at(-1)
  if(last&&a<=last[1]+1)last[1]=Math.max(last[1],b)
  else out.push([a,b])
  return out
 },[])
}
function planMask(plan,text){
 const {rings,original,registration}=registerBoundary(text),{nx,ny,axes:[[y0,,dy],[x0,,dx]]}=plan
 const polygons=Array.from(rings,([name,points])=>[name,points.map(([y,x])=>[(y-y0)/dy,(x-x0)/dx])])
 if(ny*polygons.reduce((n,p)=>n+p[1].length,0)>30000000)throw Error('Simplify the boundary or narrow the inline range for this browser scan.')
 const outer=polygons.find(p=>p[0]==='boundary')?.[1]
 const holes=polygons.filter(p=>p[0]!=='boundary')
 const rows=[],columns=new Int32Array(nx+1)
 let total=0,lines=0
 for(let y=0;y<ny;y++){
  let spans=outer?polygonRow(outer,y,nx):[[0,nx-1]]
  for(const [,points] of holes)for(const [lo,hi] of polygonRow(points,y,nx)){
   const next=[]
   for(const [a,b] of spans){
    if(b<lo||a>hi)next.push([a,b])
    else{
     if(a<lo)next.push([a,lo-1])
     if(b>hi)next.push([hi+1,b])
    }
   }
   spans=next
  }
  rows.push(spans)
  if(spans.length)lines++
  for(const [a,b] of spans){total+=b-a+1;columns[a]++;columns[b+1]--}
 }
 if(!total)throw Error('No planned bin centres remain. Check axis order and boundary coordinates.')
 let count=0
 for(let i=0;i<nx;i++){if(i)columns[i]+=columns[i-1];if(columns[i])count++}
 return {rows,columns,total,expected:[lines,count],rings,original,registration}
}
// Gate calculations use the primary survey's active buffer before display gain.
let trackSection=false,gateRadius=12,mapGate=false,gateCache=null
// Survey review shares one loaded grid and cursor with the single-view displays.
const reviewKey='seis3d.review.v1'
const reviewNames=['Four views','3D + sections','Stacked sections','Section + slice']
const reviewDefaults={layout:0,split:50,grid:1,ink:0,smooth:true,axes:true,plane:0,render:0,spacing:12}
function reviewOptions(value){
 const options={...reviewDefaults}
 for(const [k,max] of Object.entries({layout:3,split:65,grid:2,ink:3,plane:1,render:4,spacing:48})){
  if(Number.isInteger(value?.[k])&&value[k]>=(k==='split'?35:k==='spacing'?6:0)&&value[k]<=max)options[k]=value[k]
 }
 for(const k of ['axes','smooth'])if(typeof value?.[k]==='boolean')options[k]=value[k]
 return options
}
let review=reviewOptions(),reviewTiles=[],reviewSplit=null
try{review=reviewOptions(JSON.parse(localStorage.getItem(reviewKey)))}catch{}
function rememberReview(){
 try{localStorage.setItem(reviewKey,JSON.stringify(review))}catch{say('Review preferences are temporary on this device.')}
}
function isReview(){return tab===0&&$('mode').selectedIndex===4}
function startVolumeMode(){
 try{
  const mode=localStorage.getItem('seis3d.startVolume')
  if(mode==='0'||mode==='4')return +mode
 }catch{}
 return innerWidth>=1050&&innerHeight>=620?4:0
}
function reviewLayout(k){
 review.layout=k
 rememberReview()
 switchTab(0,true)
}
function reviewSettings(){
 const checks=[['axes','Axis labels and ticks'],['smooth','Smooth density image']]
 panel('Survey review settings',`<div id=reviewSettings>
 <h3>Viewport arrangement</h3>
 <div class=fields><label>Layout ${choice('reviewLayout',reviewNames,review.layout)}</label>
 <label>Primary section ${choice('reviewPlane',['Inline','Crossline'],review.plane)}</label>
 <label>First pane (%) <input type=number id=reviewRatio min=35 max=65 step=1 value="${review.split}"></label>
 <label>Open volumes in ${choice('reviewStart',['Intersecting slices','Survey review'],startVolumeMode()===4?1:0)}</label></div>
 <h3>Section annotation</h3><div class=fields>
 <label>Section display ${choice('reviewRender',['Density','Wiggle lines','Wiggle over density','Positive black fill','Two-color fill'],review.render)}</label>
 <label>Min. spacing (px) <input type=number id=reviewSpacing min=6 max=48 step=1 value="${review.spacing}"></label>
 <label>Reference grid ${choice('reviewGrid',['Off','Fine','Strong'],review.grid)}</label>
 <label>Cursor ${choice('reviewInk',['Amber','Cyan','Magenta','White'],review.ink)}</label>
 ${checks.map(([key,title])=>'<label><input type=checkbox id="review_'+key+'" '+(review[key]?'checked':'')+'> '+title+'</label>').join('')}
 </div><h3>3D orientation</h3>
 <div class=row id=reviewCameras>${['Current','Oblique','Inline','Crossline','Top'].map((name,i)=>'<button aria-pressed="'+(i===0)+'">'+name+'</button>').join('')}</div>
 <p>Click a pane title to enlarge it. Scroll a section to step through the survey. Drag a divider to resize panes. F6 cycles the arrangements.</p>
 <div class=actions><button id=reviewDefaults>Defaults</button><button class=push onclick="closeLab()">Cancel</button><button id=reviewApply class=primary>Apply</button></div></div>`)
 let camera=0
 const buttons=[...$('reviewCameras').children]
 buttons.forEach((button,i)=>button.onclick=()=>{
  camera=i
  buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
 })
 $('reviewDefaults').onclick=()=>{
  for(const [id,value] of Object.entries({reviewLayout:0,reviewPlane:0,reviewRatio:50,reviewStart:1,reviewGrid:1,reviewInk:0,reviewRender:0,reviewSpacing:12}))$(id).value=value
  checks.forEach(([key])=>$('review_'+key).checked=true)
  buttons[1].click()
 }
 $('reviewApply').onclick=()=>{
  const ratio=$('reviewRatio')
  if(!ratio.value||!ratio.validity.valid){ratio.focus();return warn('Enter a whole percentage from 35 to 65.')}
  const spacing=$('reviewSpacing')
  if(!spacing.value||!spacing.validity.valid){spacing.focus();return warn('Enter a whole spacing from 6 to 48 pixels.')}
  review=reviewOptions({spacing:spacing.valueAsNumber,render:num('reviewRender'),layout:num('reviewLayout'),plane:num('reviewPlane'),grid:num('reviewGrid'),ink:num('reviewInk'),
    split:num('reviewRatio'),smooth:$('review_smooth').checked,axes:$('review_axes').checked})
  rememberReview()
  let saved=true
  try{localStorage.setItem('seis3d.startVolume',num('reviewStart')?'4':'0')}catch{saved=false}
  if(camera){
   reset(false)
   ;[yaw,pitch]=[[0,0],[.64,.43],[0,.055],[Math.PI/2,.055],[0,1.52]][camera]
  }
  closeLab();switchTab(0,true)
  if(!saved)say('Startup view could not be saved on this device.')
 }
}
const reviewGlyphs=['M2 2h16v16H2zM2 10h16M10 2v16','M2 2h16v16H2zM11 2v16m0-8h7','M2 2h16v16H2zM2 10h16','M2 2h16v16H2zM10 2v16']
function reviewBar(){
 $('quickWig').title=isReview()?'Open a single wiggle section (W)':'Toggle wiggles (W)'
 $('reviewStrip').hidden=!isReview()
 $('planeRender').value=review.render
 if(!isReview())return
 $('reviewLayouts').innerHTML=reviewNames.map((name,i)=>`<button aria-label="${name}" aria-pressed="${review.layout===i}" title="${name}" onclick="reviewLayout(${i})"><svg viewBox="0 0 20 20"><path d="${reviewGlyphs[i]}"/></svg></button>`).join('')
 $('reviewLabel').textContent=reviewNames[review.layout]
}
function reviewBoxes(){
 const half=Math.round(W*review.split/100),row=Math.round(L*review.split/100),other=Math.round(L/2)
 const first=review.plane,second=1-first
 // 0 inline, 1 crossline, 2 horizontal slice, 3 scene
 const small=W<490||L<360
 const layout=small?2:review.layout
 reviewSplit=layout===2?{y:row}:{x:half}
 if(layout===0)return [[3,0,0,half,other],[first,half,0,W-half,other],[2,0,other,half,L-other],[second,half,other,W-half,L-other]]
 if(layout===1)return [[3,0,0,half,L],[first,half,0,W-half,other],[second,half,other,W-half,L-other]]
 if(layout===2)return [[first,0,0,W,row],[second,0,row,W,L-row]]
 return [[first,0,0,half,L],[2,half,0,W-half,L]]
}
function reviewHit(x,y){
 if(!isReview())return null
 return reviewTiles.find(t=>x>=t.x&&x<t.x+t.w&&y>=t.y&&y<t.y+t.h)
}
function reviewDivider(x,y){
 if(!isReview()||!reviewSplit)return ''
 if(Math.abs(x-reviewSplit.x)<=4)return 'x'
 if(Math.abs(y-reviewSplit.y)<=4)return 'y'
 return ''
}
function openReviewTile(k){
 if(k===3)setSceneMode(0)
 else{sectionType=[0,1,4][k];switchTab(1)}
}
function reviewInkColor(){return ['#ffc347','#32f2fa','#ff60e8','#ffffff'][review.ink]}
function drawReview(){
 const fixed=!$('structureKey').hidden
 const nx=X.length,ny=Y.length,n=D.n
 const dims=[[nx,n,B,Z],[ny,n,A,Z],[nx,ny,B,A]]
 const get=[(x,z)=>amp(at(x,A),z),(y,z)=>amp(at(B,y),z),(x,y)=>amp(at(x,y),Z)]
 const images=[]
 function image(k){
  return images[k]??=raster(dims[k][0],dims[k][1],get[k],fixed)
 }
 const titles=['Inline '+Y[A],'Crossline '+X[B],slicePosition(Z),'3D intersection']
 const colors=theme[7]?['#1260af','#8c47ad','#a46711','#007368']:['#63b4ff','#c59bfc','#ffbf67','#4fd2bb']
 const ink=reviewInkColor()
 const top=29
 function plate(k,w,h,step){
  c.fillStyle=mix(theme[2],theme[3],.52);c.fillRect(0,0,w,top)
  c.fillStyle=colors[k];c.fillRect(0,0,3,top)
  c.font='600 12px '+uiFonts[uiState.font];c.fillStyle=theme[4];c.textAlign='left'
  c.fillText(titles[k],12,19,Math.max(55,w-50))
  const axis=step?'1 in '+step+'  ·  '+verticalTitle():['XL  /  '+verticalTitle(),'IL  /  '+verticalTitle(),'XL  /  IL','IL '+Y[A]+'   XL '+X[B]][k]
  if(w>c.measureText(titles[k]).width+axis.length*7+80)label(axis,w-37,19,theme[5],'right')
  else if(step&&w>175)label('1 in '+step,w-37,19,theme[5],'right')
  const b=w-22
  c.beginPath();c.strokeStyle=theme[5];c.lineWidth=1.2
  for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
   const x=b+10*u,y=10+10*v
   c.moveTo(x,y+(v?-4:4));c.lineTo(x,y);c.lineTo(x+(u?-4:4),y)
  }
  c.stroke()
 }
 function drawPlane(k,w,h,render){
  const [m,l,i,j]=dims[k],axes=review.axes&&w>=190&&h>=116
  const a=axes?46:5,b=axes?top+23:top+5,s=w-a-(axes?18:5),t=h-b-(axes?12:5)
  if(s<5||t<5)return ()=>null
  c.imageSmoothingEnabled=review.smooth&&!fixed
  if(!render.kind||render.kind===2)c.drawImage(image(k),a,b,s,t)
  if(render.kind)render.step=drawWiggles(a,b,s,t,m,l,get[k],render)
  if(k<2)drawHorizons(a,b,s,t,m,l,k===0?u=>at(u,A):u=>at(B,u))
  c.font='12px '+uiFonts[3];c.fillStyle=theme[5]
  const x=a+s*(i+.5)/m,y=b+t*(j+.5)/l
  const tagX=Math.min(w-25,Math.max(a,x)),tagY=Math.min(b+t,Math.max(b,y))
  const steps=(size,len,spacing)=>Math.min(len-1,Math.max(1,Math.floor(size/spacing)))
  for(const vertical of [false,true]){
   const len=vertical?l:m,size=vertical?t:s,count=steps(size,len,vertical?57:88)
   for(let p=0;p<=count;p++){
    const idx=count?Math.round((len-1)*p/count):0,pos=size*(idx+.5)/len
    if(review.grid&&p&&p<count){
     const dark=render.kind&&![2,7].includes(render.kind)&&!theme[7]
     const color=(dark?'#b3d2ef':'#142a47')+(review.grid===1?'30':'6e')
     if(vertical)line([a,b+pos],[a+s,b+pos],color)
     else line([a+pos,b],[a+pos,b+t],color)
    }
    if(!axes)continue
    if(vertical?Math.abs(b+pos-tagY)<18:Math.abs(a+pos-tagX)<57)continue
    if(vertical){
     line([a-4,b+pos],[a,b+pos],gridInk)
     c.textAlign='right';c.fillText(k===2?Y[idx]:verticalValue(idx),a-7,b+pos+4,37)
    }else{
     line([a+pos,b-4],[a+pos,b],gridInk)
     c.textAlign='center';c.fillText((k===1?Y:X)[idx],a+pos,b-8,Math.min(64,w/5))
    }
   }
  }
  if(axes){
   c.fillStyle=ink
   c.fillRect(tagX-24,b-21,48,17);c.fillRect(1,tagY-8,a-5,17)
   c.fillStyle='#06121d';c.textAlign='center'
   c.fillText((k===1?Y:X)[i],tagX,b-8,44)
   c.fillText(k===2?Y[j]:verticalValue(j),(a-3)/2,tagY+4,a-8)
  }
  c.beginPath();c.moveTo(a,y);c.lineTo(a+s,y);c.moveTo(x,b);c.lineTo(x,b+t)
  c.strokeStyle='#051121ae';c.lineWidth=3;c.stroke();c.strokeStyle=ink;c.lineWidth=1;c.stroke()
  c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.stroke()
  faultPlane(c,k,a,b,s,t,m,l,[A,B,Z][k])
  return (px,py,click)=>{
   const coordinate=(px-a)*m/s,v=Math.floor((py-b)*l/t)
   if(coordinate<0||coordinate>=m||v<0||v>=l)return ''
   // Without density, only the displayed trace centers can be picked.
   const u=render.step&&render.kind!==2
    ?Math.min(Math.floor((m-1)/render.step),Math.round((coordinate-.5)/render.step))*render.step
    :Math.floor(coordinate)
   const [xx,yy,z]=k===0?[u,A,v]:k===1?[B,u,v]:[u,v,Z]
   if(click==='inspect')return {j:at(xx,yy),z}
   if(click){B=xx;A=yy;Z=z;switchTab(0,true)}
   return describeSample(xx,yy,z)
  }
 }
 const boxes=reviewBoxes()
 $('planeRender').disabled=fixed
 $('planeRender').title=fixed?'Fixed attribute scale uses density only':'Vertical sections only. Trace interval is shown in each pane.'
 if(!boxes.some(([k])=>k===3))syncSliceCursor()
 if(!exportScale)$('reviewLabel').textContent=boxes.length===2&&boxes[1][0]!==2&&review.layout!==2?'Stacked · narrow':reviewNames[review.layout]
 reviewTiles=boxes.map(([k,x,y,width,height])=>{
  const w=width-4,h=height-4
  c.save();c.translate(x+2,y+2);c.beginPath();c.rect(0,0,w,h);c.clip()
  c.fillStyle=theme[1];c.fillRect(0,0,w,h)
  const render={kind:k>=2||fixed?0:[0,1,2,7,5][review.render],spacing:review.spacing,opacity:.9,stroke:.85}
  let hit
  if(k===3){
   c.save();c.translate(0,top);c.beginPath();c.rect(0,0,w,h-top);c.clip()
   const oldW=W,oldL=L
   try{
    W=w;L=h-top
    scene([image(1),image(0),image(2)])
    const pick=probe
    hit=(x,y,click)=>pick(x,y-top,click)
   }finally{W=oldW;L=oldL;c.restore()}
  }else hit=drawPlane(k,w,h,render)
  plate(k,w,h,render.step);c.restore()
  return {k,x:x+2,y:y+2,w,h,hit}
 })
 c.fillStyle=gridInk
 if(reviewSplit.x)c.fillRect(reviewSplit.x-1,L/2-18,2,36)
 else c.fillRect(W/2-18,reviewSplit.y-1,36,2)
 probe=(x,y,click)=>{
  const t=reviewHit(x,y)
  if(!t)return ''
  if(y-t.y<top){
   if(click==='inspect')return null
   if(click)openReviewTile(t.k)
   return 'Enlarge '+titles[t.k]
  }
  return t.hit(x-t.x,y-t.y,click)
 }
}

const reviewHint='Click to position · Title to enlarge · Wheel to step · F6 layout'
function sceneModes(){
 const icons=['M2 5l10-3v13L2 18zM7 2l11 4v12L7 14z','M2 5l8-4 8 4v10l-8 4-8-4zM2 5l8 4 8-4M10 9v10','M2 2h16v16H2zM2 10h16M10 2v16','M1 6l9-4 9 4-9 4zM1 10l9 4 9-4M1 14l9 4 9-4']
 icons.push(reviewGlyphs[0])
 const names=['Slices','Block','Linked','Volume','Review']
 return '<div class=sceneModes>'+[4,0,1,2,3].map(i=>{
  const name=names[i]
  return '<button title="'+$('mode').options[i].text+'" aria-label="'+name+'" aria-pressed="'+($('mode').selectedIndex===i)+'" onclick="setSceneMode('+i+')"><svg viewBox="0 0 20 20"><path d="'+icons[i]+'"/></svg><span>'+name+'</span></button>'}).join('')+'</div>'
}
function setSceneMode(i){$('mode').selectedIndex=i;switchTab(0)}
function gateBounds(){
 return [Math.max(0,Z-gateRadius),Math.min(D.n-1,Z+gateRadius)]
}
function traceGate(values,j,n,start,end){
 let sum=0,count=0,peak=0,absolute=0
 if(j>=0)for(let k=j*n+start;k<=j*n+end;k++){
  const value=values[k]
  if(!Number.isFinite(value))continue
  sum+=value*value;absolute+=Math.abs(value);count++;peak=Math.max(peak,Math.abs(value))
 }
 return {count,rms:count?Math.sqrt(sum/count):NaN,peak:count?peak:NaN,mean:count?absolute/count:NaN}
}
function gateUnit(){return depthVelocity?' ≈m':D.depthStep?' m':D.dt?' ms':' samples'}
function gateText(a,b){return verticalValue(a)+'–'+verticalValue(b)+gateUnit()}
function gateNumber(v){return Number.isFinite(v)?String(+v.toPrecision(5)):'—'}
// Read the existing trace buffer in place. Publish all three maps atomically.
let gateJob=null
const gateNames=['RMS','Peak |A|','Mean |A|']
function clearGateMap(){
 gateCache=null
 if(gateJob)clearTimeout(gateJob.timer)
 gateJob=null
}
function sameGate(job){
 if(!job||!mapGate||tab!==0||$('mode').selectedIndex!==2||!volume)return false
 const [a,b]=gateBounds()
 return job.grid===G&&job.values===(processed||D.values)&&job.a===a&&job.b===b&&job.n===D.n
}
function gateTile(job){
 const {grid,values,a,b,n,maps}=job
 const width=b-a+1,end=Math.min(grid.length,job.next+Math.min(8192,Math.floor(131072/width)))
 for(let i=job.next;i<end;i++){
  const j=grid[i],{rms,peak,mean,count}=traceGate(values,j,n,a,b)
  if(count!==width){
   if(j<0)job.missing++
   else job.incomplete++
   for(const map of maps)map.data[i]=NaN
   continue
  }
  maps[0].data[i]=rms;maps[1].data[i]=peak;maps[2].data[i]=mean
  for(const map of maps)map.max=Math.max(map.max,map.data[i])
 }
 job.next=end
 job.tiles++
}
function gateBatch(job){
 if(job!==gateJob)return
 if(!sameGate(job)){clearGateMap();return}
 const start=performance.now()
 do{gateTile(job)}while(job.next<job.grid.length&&performance.now()-start<5)
 job.compute+=performance.now()-start
 if(job.next<job.grid.length){
  $('gateProgress').value=job.next
  job.timer=setTimeout(()=>gateBatch(job),0)
 }else{
  finishGateMap(job)
  paint()
 }
}
function finishGateMap(job){
 job.elapsed=performance.now()-job.start
 gateCache=job
 gateJob=null
}
function gateSurface(){
 const metric=$('gateAttribute').selectedIndex
 if(sameGate(gateCache))return gateCache.maps[metric]
 if(sameGate(gateJob))return null
 clearGateMap()
 if(G.length>1500000)return null
 const [a,b]=gateBounds()
 const job={grid:G,values:processed||D.values,n:D.n,a,b,next:0,tiles:0,missing:0,incomplete:0,
  start:performance.now(),compute:0,maps:gateNames.map(name=>({name,a,b,data:new Float32Array(G.length),max:0}))}
 if(G.length*(b-a+1)<=1000000&&G.length<=50000){
  while(job.next<G.length)gateTile(job)
  job.compute=performance.now()-job.start
  finishGateMap(job)
  return job.maps[metric]
 }
 gateJob=job
 job.timer=setTimeout(()=>gateBatch(job),0)
 return null
}
function gateStatus(active){
 const name=gateNames[$('gateAttribute').selectedIndex]
 const pending=active&&!!gateJob
 $('gateAttributeRow').hidden=$('rmsSurfaceToggle').hidden=!volume
 if($('quickRms')){
  $('quickRms').setAttribute('aria-pressed',String(active))
  $('quickRms').textContent=pending?'Cancel map':name+' map'
 }
 $('rmsSurfaceToggle').setAttribute('aria-pressed',String(active))
 $('rmsSurfaceToggle').textContent=pending?'Cancel map':active?'Return to sample slice':'Show '+name+' map'
 $('gateProgress').hidden=!pending
 $('mapFiles').hidden=!active||!sameGate(gateCache)
 const info=$('gateError')
 if(!active){info.textContent='';return}
 if(pending){
  $('gateProgress').max=G.length
  $('gateProgress').value=gateJob.next
  info.textContent='Computing maps on CPU · Sample slice visible'
 }else if(gateCache){
  const {missing,incomplete,elapsed}=gateCache,total=G.length
  info.textContent=(total-missing-incomplete).toLocaleString()+' / '+total.toLocaleString()+' bins · CPU '+Math.round(elapsed)+' ms'+
   (missing+incomplete?' · Gray bins · '+missing+' missing, '+incomplete+' incomplete':'')
 }else info.textContent='Grid exceeds 1.5 million bins. Showing the sample slice.'
}
$('gateAttribute').onchange=()=>paint()
function drawTraceGate(){
 if($('traceDock').hidden)return
 const j=volume&&(tab===0||tab===1&&[0,1,4].includes(sectionType))?at(B,A):trace
 const [a,b]=gateBounds(),values=processed||D.values
 const {count,rms,peak,mean}=traceGate(values,j,D.n,a,b)
 $('gateSource').textContent=j>=0?'#'+sourceId(j):'Missing bin'
 $('gateRms').textContent=gateNumber(rms)
 $('gateMean').textContent=gateNumber(mean)
 $('gatePeak').textContent=gateNumber(peak)
 $('gateValid').textContent=count+' / '+(b-a+1)
 $('gateCenter').textContent=Z
 $('traceIntervalText').textContent=(processed?'Result':'Original')+' · '+gateText(a,b)
 const active=mapGate&&tab===0&&$('mode').selectedIndex===2
 if(active)gateSurface()
 gateStatus(active)
 const el=$('gateWave'),w=el.clientWidth,h=el.clientHeight
 if(!w||!h)return
 el.setAttribute('aria-valuemax',D.n-1);el.setAttribute('aria-valuenow',Z)
 const d=Math.min(2,devicePixelRatio),ctx=el.getContext('2d')
 el.width=w*d;el.height=h*d;ctx.scale(d,d)
 ctx.fillStyle=mix(theme[1],theme[6],.22);ctx.fillRect(a*w/D.n,0,Math.max(1,(b-a+1)*w/D.n),h)
 ctx.fillStyle=gridInk;ctx.fillRect(0,h/2,w,1)
 if(j<0)return
 const start=j*D.n
 let max=0,pen=false
 for(let i=0;i<D.n;i++)if(Number.isFinite(values[start+i]))max=Math.max(max,Math.abs(values[start+i]))
 ctx.strokeStyle=theme[6];ctx.beginPath()
 for(let i=0;i<D.n;i++){
  const v=values[start+i]
  if(!Number.isFinite(v)){pen=false;continue}
  ctx[pen?'lineTo':'moveTo']((i+.5)*w/D.n,h*(.5-.45*v/(max||1)))
  pen=true
 }
 ctx.stroke();ctx.fillStyle=theme[7]?'#ae4900':'#ffb446';ctx.fillRect((Z+.5)*w/D.n,0,1.5,h)
}
function gateLocate(z){
 z=Math.max(0,Math.min(D.n-1,z))
 if($('rZ'))moveAxis('Z',z)
 else{Z=z;paint()}
}
$('gateWave').onclick=e=>gateLocate(Math.floor(e.offsetX*D.n/e.currentTarget.clientWidth))
$('gateWave').onkeydown=e=>{
 const target={ArrowLeft:Z-1,ArrowRight:Z+1,ArrowDown:Z-1,ArrowUp:Z+1,Home:0,End:D.n-1}[e.key]
 if(target!=null){e.stopPropagation();e.preventDefault();gateLocate(target)}
}
$('gateRadius').onchange=e=>{
 const field=e.target
 if(field.validity.valid&&Number.isInteger(field.valueAsNumber))gateRadius=field.valueAsNumber
 field.value=gateRadius;paint()
}
$('rmsSurfaceToggle').onclick=()=>{
 mapGate=!(mapGate&&tab===0&&$('mode').selectedIndex===2)
 if(!mapGate)clearGateMap()
 setSceneMode(2)
}
function sectionPlate(a,b,w,h,m,n,id,k,flat,line2D){
 const title=['Inline '+Y[A],'Crossline '+X[B],'Shot gather','Trace section',slicePosition(Z),'Random line'][k]
 const axis=line2D?'CDP / trace':['Crossline','Inline','Channel','Trace','Crossline','Line'][k]
 const top=Math.max(0,b),bottom=Math.min(L,b+h)
 c.save()
 if(zoom===1&&V===1&&dx===0&&dy===0&&W>340){
  c.fillStyle=theme[2];c.fillRect(0,0,W,33)
  c.fillStyle=theme[6];c.fillRect(12,9,3,15)
  c.fillStyle=theme[4];c.font='600 13px '+uiFonts[uiState.font];c.textAlign='left'
  c.fillText(title,23,22,W*.43)
  label(axis+'  /  '+(flat?'Inline':verticalTitle()),W-16,22,undefined,'right')
  const count=Math.min(40,Math.max(5,5*Math.floor(w/95)))
  for(let i=0;i<=count;i++){
   const x=a+w*i/count
   line([x,b],[x,b-(i%(count/5)?4:8)],gridInk)
  }
  for(let i=0;i<=25;i++){
   const y=b+h*i/25
   line([a-(i%5?4:8),y],[a,y],gridInk)
   line([a+w,y],[a+w+(i%5?4:8),y],gridInk)
  }
  label(m+' × '+n+'  ·  '+sampleQuantity(),a,L-23)
  if(W>650)label(trackSection?'Inspect  ·  click to position':flat?'Click for trace':'Click for trace  ·  Shift-click to pick',a+w,L-23,theme[5],'right')
 }
 if(trackSection){
  let i=k===0||flat?B:k===1?A:-1
  if(i<0)for(let p=0;p<m;p++)if(id(p,0)===trace){i=p;break}
  const x=a+w*(i+.5)/m,y=b+h*((flat?A:Z)+.5)/n
  if(i>=0&&top<bottom){
   c.beginPath();c.rect(a,b,w,h);c.clip()
   c.strokeStyle='#142336';c.lineWidth=2.5;c.beginPath()
   c.moveTo(x,top);c.lineTo(x,bottom);c.moveTo(a,y);c.lineTo(a+w,y);c.stroke()
   c.strokeStyle='#ffc155';c.lineWidth=1;c.stroke()
  }
 }
 c.restore()
}
// This thumbnail uses grid indices. It is not a projected survey map.
let locatorCache=null
function drawLocator(){
 const el=$('surveyLocator')
 if(locatorCache&&locatorCache.values!==(processed||D.values))locatorCache=null
 $('locatorGroup').hidden=!volume||D.preview||![0,1].includes(tab)||tab===1&&![0,1,4].includes(sectionType)
 if($('locatorGroup').hidden||!el.clientWidth)return
 const nx=X.length,ny=Y.length,values=processed||D.values
 const fixed=!$('structureKey').hidden
 const key=[Z,limit,fixed?attributeScale().max:0,$('palette').selectedIndex,$('flip').checked,fixed,JSON.stringify(ramps[$('palette').selectedIndex])].join('/')
 if(!locatorCache||locatorCache.values!==values||locatorCache.grid!==G||locatorCache.key!==key){
  const m=Math.min(nx,480),n=Math.min(ny,320)
  const image=raster(m,n,(i,k)=>amp(at(Math.floor((i+.5)*nx/m),Math.floor((k+.5)*ny/n)),Z),fixed)
  locatorCache={values,grid:G,key,image}
 }
 const w=el.clientWidth,h=el.clientHeight,d=Math.min(2,devicePixelRatio)
 el.width=w*d;el.height=h*d
 const ctx=el.getContext('2d')
 ctx.scale(d,d);ctx.imageSmoothingEnabled=false;ctx.drawImage(locatorCache.image,0,0,w,h)
 const x=(B+.5)*w/nx,y=(A+.5)*h/ny
 ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.moveTo(x,0);ctx.lineTo(x,h)
 ctx.strokeStyle='#152536';ctx.lineWidth=3;ctx.stroke()
 ctx.strokeStyle='#ffd262';ctx.lineWidth=1;ctx.stroke()
 $('locatorCaption').textContent='IL '+Y[A]+'   XL '+X[B]
 $('locatorDepth').textContent=verticalValue(Z)+gateUnit()
}
function locateBin(x,y){
 x=Math.max(0,Math.min(X.length-1,x));y=Math.max(0,Math.min(Y.length-1,y))
 const j=at(x,y)
 if(j<0)return say('Missing bin · IL '+Y[y]+' · XL '+X[x])
 linkTrace(j)
 if(tab===0&&![0,2,4].includes($('mode').selectedIndex))setSceneMode(0)
 else switchTab(tab,true)
}
$('surveyLocator').onclick=e=>{
 const el=e.currentTarget
 locateBin(Math.floor(e.offsetX*X.length/el.clientWidth),Math.floor(e.offsetY*Y.length/el.clientHeight))
}
$('surveyLocator').onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
 e.stopPropagation();e.preventDefault()
 locateBin(B+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),A+(e.key==='ArrowDown')-(e.key==='ArrowUp'))
}
