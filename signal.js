// Seis3D · Trace diagnostics. Always measure the loaded source, independent of display gain.
function signalReview(){
 if(!D?.values||D.preview)return say('Load sample data before running signal diagnostics.')
 const source=D,box=document.createElement('dialog')
 box.id='signalDesk'
 box.innerHTML=`<style>
 #signalDesk{width:min(1240px,96vw);height:min(840px,94dvh);max-width:none;max-height:none;padding:0;border:1px solid var(--edge);border-radius:12px;background:var(--bg);color:var(--ink);box-shadow:0 28px 90px #0008;font:13px system-ui;overflow:auto}
 #signalDesk::backdrop{background:#030915b8;backdrop-filter:blur(4px)}
 #signalDesk *{box-sizing:border-box}
 #signalDesk .band{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 #signalDesk .topline{padding:14px 20px;background:var(--panel);border-bottom:1px solid var(--line)}
 #signalDesk strong{font-size:17px;letter-spacing:-.35px}
 #signalDesk .spacer{flex:1}
 #signalDesk .subtle{color:var(--mut);font-size:12px;line-height:1.55}
 #signalDesk .primary{background:var(--a);color:var(--on);font-weight:650;border-color:transparent}
 #signalDesk .body{padding:16px 20px}
 #signalDesk .stats,#signalDesk .pair{display:grid;gap:12px;margin:14px 0;grid-template-columns:repeat(4,1fr)}
 #signalDesk .pair{grid-template-columns:1.35fr 1fr}
 #signalDesk .tile{min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px 15px}
 #signalDesk .stats b{display:block;font:600 23px system-ui;font-variant-numeric:tabular-nums;letter-spacing:-.6px;margin-top:4px}
 #signalDesk canvas{display:block;position:static;width:100%;height:192px;margin:12px 0 6px;background:#0b1421;border-radius:4px}
 #signalDesk #sdMap{cursor:crosshair;image-rendering:pixelated}
 #signalDesk .scroll{max-height:245px;overflow:auto;border:1px solid var(--line);border-radius:6px;margin-top:10px}
 #signalDesk table{width:100%;font:12px ui-monospace,monospace;border-collapse:collapse;white-space:nowrap}
 #signalDesk td,#signalDesk th{text-align:right;padding:7px 10px;border-bottom:1px solid var(--line);color:var(--ink)}
 #signalDesk th{position:sticky;top:0;background:var(--panel);font:600 12px system-ui;color:var(--mut)}
 #signalDesk td:last-child{text-align:left}
 #signalDesk tbody tr{cursor:pointer}
 #signalDesk tbody tr:hover,#signalDesk .chosen{background:var(--tint)}
 #signalDesk input{width:78px}
 #signalDesk details{margin-top:12px;line-height:1.6}
 #signalDesk progress{width:100%;accent-color:var(--a)}
 @media(max-width:820px){#signalDesk .pair{grid-template-columns:1fr}#signalDesk .stats{grid-template-columns:1fr 1fr}}
 </style>
 <div class="band topline"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="var(--a)" stroke-width="2"><path d="M1 14H6L9 7L13 23L17 3L21 17L23 14H27"/></svg><strong>Signal diagnostics</strong><span class=spacer></span><button id=sdCsv disabled>Trace CSV</button><button id=sdJson disabled>Review JSON</button><button id=sdClose>Close</button></div>
 <div class=body><div id=sdScope style="overflow-wrap:anywhere"></div>
 <p class=subtle>Original loaded amplitudes · All loaded traces, independent of table filters and processing · Sample indices start at zero</p>
 <div class=band><label>First <input type=number id=sdLo min=0 value=0></label><label>Last <input type=number id=sdHi min=0 value="${D.n-1}"></label>
 <label>RMS ratio <select id=sdRatio><option>3</option><option selected>5</option><option>10</option></select> ×</label>
 <button class=primary id=sdRun>Run analysis</button><span id=sdStatus role=status class=subtle></span></div>
 <progress id=sdProgress value=0 max=1></progress>
 <div id=sdResults hidden><div class=stats id=sdStats></div>
 <div class=pair><div class=tile><div class=band><b id=sdGrid></b><span class=spacer></span><select id=sdLayer><option>Findings</option><option>RMS amplitude</option><option>Peak / RMS</option><option>DC / RMS</option></select></div>
 <div style="position:relative"><canvas id=sdMap></canvas><i id=sdMark style="position:absolute;width:11px;height:11px;border-radius:100%;border:2px solid white;box-shadow:0 0 0 2px #0b1524;transform:translate(-50%,-50%);pointer-events:none"></i></div><div class=subtle id=sdLegend></div></div>
 <div class=tile><div class=band><b id=sdTrace></b><span class=spacer></span><select id=sdPlot><option>Waveform</option><option>Spectrum</option></select><button id=sdOpen>Open trace ↗</button></div><canvas width=960 height=384 id=sdWave></canvas><div id=sdDetail class=subtle></div></div></div>
 <div class=band><b>Trace review</b><select id=sdFilter></select><select id=sdSort><option>File order</option><option>Highest RMS</option><option>Lowest RMS</option><option>Largest crest factor</option></select><span class=spacer></span><span id=sdRange class=subtle></span><button id=sdBack>Previous</button><button id=sdNext>Next</button></div>
 <div class=scroll><table><thead><tr><th>Trace</th><th>Inline</th><th>Crossline</th><th>Finite</th><th>RMS</th><th>Peak</th><th>Crest</th><th>DC / RMS</th><th>Findings</th></tr></thead><tbody id=sdRows></tbody></table></div>
 <details><summary>Methods and limits</summary>RMS and mean use finite samples in the inclusive gate. Reference RMS is the median of positive, fully finite trace RMS values. High and low limits multiply and divide that reference by the selected ratio. Crest = absolute peak / RMS. Spike candidates exceed 8. DC candidates have |mean| / RMS above 0.35. A repeated extreme requires four consecutive identical nonzero values at the absolute peak. Flat and zero flags require complete finite data. Short gates, mutes, varying gain and geology can affect these tests. Review candidates against the survey specification. Map cells show traces, with no spatial interpolation. Blank cells have no trace. CSV includes every assessed trace. JSON includes settings, counts and flagged traces.</details></div></div>`
 document.body.append(box)
 const el=id=>box.querySelector('#sd'+id)
 box.onclose=()=>box.remove()
 box.onkeydown=e=>e.stopPropagation()
 el('Close').onclick=()=>box.close()
 box.showModal()
 const count=D.count,n=D.n,fmt=x=>Number.isFinite(x)?Number(x.toPrecision(4)).toString():'—'
 const num=x=>x.toLocaleString('en-US')
 const scope=(D.demo?'Synthetic':D.region?'Extract · source trace IDs':isWindow()?'Loaded window of '+num(D.total):'Loaded dataset')+' · '+D.name+(D.options?.exchange?.dataset?' · '+D.options.exchange.dataset:'')+' · '+num(count)+' traces × '+num(n)+' samples'
 el('Scope').textContent=scope
 const rules=['Outside gate','Non-finite','Zero signal','Flat','Low RMS','High RMS','Spike','DC bias','Repeated peak']
 let rows,lo,hi,ratio,median,counts,chosen,ids,page,cells,w,h,busy=false
 const names=r=>rules.filter((_,i)=>r.mask&(1<<i)).join(' · ')
 function invalidate(){
  el('Results').hidden=el('Csv').disabled=el('Json').disabled=true
  el('Status').textContent='Run analysis to update'
 }
 for(const id of ['Lo','Hi','Ratio'])el(id).oninput=invalidate
 async function run(){
  if(busy)return
  invalidate()
  lo=el('Lo').valueAsNumber;hi=el('Hi').valueAsNumber;ratio=+el('Ratio').value
  if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo<0||hi<lo||hi>=n){
   el('Status').textContent='Choose an inclusive range from 0 to '+(n-1)
   return
  }
  busy=true
  const lock=v=>{for(const key of ['Run','Lo','Hi','Ratio'])el(key).disabled=v}
  lock(true)
  el('Progress').hidden=false
  el('Status').textContent='Scanning…'
  rows=[];counts=rules.map(()=>0)
  const baseline=[]
  let bad=0,assessed=0,last=performance.now()
  try{
   for(let j=0;j<count;j++){
    if((j&127)===0&&performance.now()-last>25){
     el('Progress').value=j/count
     await new Promise(resolve=>setTimeout(resolve,0))
     if(!box.open||source!==D){box.close();return}
     last=performance.now()
    }
    const end=Math.min(hi+1,D.variable?val(j,16)||D.binaryN||n:n)
    let valid=0,sum=0,sq=0,peak=0,min=Infinity,max=-Infinity,prev,streak=0,plateau=0
    for(let k=lo;k<end;k++){
     const x=D.values[j*n+k]
     if(!Number.isFinite(x)){streak=0;continue}
     valid++;sum+=x;sq+=x*x;min=Math.min(min,x);max=Math.max(max,x)
     streak=x===prev?streak+1:1;prev=x
     if(Math.abs(x)>peak){peak=Math.abs(x);plateau=0}
     if(Math.abs(x)===peak)plateau=Math.max(plateau,streak)
    }
    const length=Math.max(0,end-lo),missing=length-valid
    bad+=missing;assessed+=length
    const rms=valid?Math.sqrt(sq/valid):null,crest=rms?peak/rms:null,dc=rms?sum/valid/rms:null
    let mask=!length?1:missing?2:!peak?4:min===max?8:0
    if(rms&&!missing)baseline.push(rms)
    if(crest>8)mask|=64
    if(Math.abs(dc)>.35)mask|=128
    if(peak&&plateau>=4)mask|=256
    rows.push({trace:sourceId(j),inline:volume?val(j,20):null,crossline:volume?val(j,21):null,valid,missing,rms,peak:valid?peak:null,crest,dc,mask})
   }
   baseline.sort((a,b)=>a-b)
   const m=baseline.length>>1
   median=baseline.length?(baseline.length%2?baseline[m]:(baseline[m]+baseline[m-1])/2):null
   let flagged=0
   for(const r of rows){
    if(median&&r.rms&&!r.missing)r.mask|=r.rms>median*ratio?32:r.rms<median/ratio?16:0
    if(r.mask)flagged++
    rules.forEach((_,i)=>{if(r.mask&(1<<i))counts[i]++})
   }
   el('Stats').innerHTML=[['Traces to review',num(flagged)],['Median live RMS',fmt(median)],['Invalid samples',num(bad)],['Samples assessed',num(assessed)]].map(([k,v])=>'<div class=tile><span class=subtle>'+k+'</span><b>'+v+'</b></div>').join('')
   el('Filter').replaceChildren(new Option('All traces','-2'),new Option('Flagged ('+flagged+')','-1'),...rules.map((s,i)=>new Option(s+' ('+counts[i]+')',i)))
   el('Filter').value=flagged?'-1':'-2'
   el('Results').hidden=el('Csv').disabled=el('Json').disabled=false
   el('Status').textContent='Complete · '+num(count)+' traces'
   el('Progress').hidden=true
   w=volume?X.length:Math.min(512,Math.ceil(Math.sqrt(count*2.5)))
   h=volume?Y.length:Math.ceil(count/w)
   cells=volume?G:Int32Array.from({length:w*h},(_,j)=>j<count?j:-1)
   el('Grid').textContent=volume?'Inline ↓  ×  Crossline →':'File order · '+w+' per row'
   if(!flagged&&el('Layer').selectedIndex===0)el('Layer').selectedIndex=1
   filter();map()
  }catch(e){invalidate();el('Status').textContent=e.message}
  finally{busy=false;lock(false)}
 }
 let lookup,mw,mh
 function map(){
  const canvas=el('Map'),layer=el('Layer').selectedIndex
  mw=canvas.width=Math.min(w,1200);mh=canvas.height=Math.min(h,500)
  const ctx=canvas.getContext('2d'),pic=ctx.createImageData(mw,mh)
  lookup=new Int32Array(mw*mh).fill(-1)
  const scores=new Float32Array(mw*mh).fill(-1)
  const colors=[[38,95,116],[255,188,86],[241,100,112],[173,140,255]]
  for(let i=0;i<cells.length;i++){
   const j=cells[i]
   if(j<0)continue
   const r=rows[j],k=Math.floor(i%w*mw/w)+Math.floor(Math.floor(i/w)*mh/h)*mw
   const level=r.mask&3?3:r.mask&12?2:r.mask?1:0
   const score=!layer?level:layer===1?Math.min(1,(r.rms||0)/((median||1)*2)):layer===2?Math.min(1,r.crest/10):Math.abs(r.dc)
   if(score<=scores[k])continue
   scores[k]=score;lookup[k]=j
   const c=layer?[28+210*score,57+159*Math.sqrt(score),99+110*Math.sin(score*Math.PI)]:colors[level]
   pic.data.set([...c,255],k*4)
  }
  ctx.putImageData(pic,0,0)
  el('Legend').innerHTML=(layer?'<span style="display:inline-block;width:90px;height:9px;background:linear-gradient(90deg,#1c3963,#85a9d1,#eed863)"></span> 0 – '+[0,fmt(2*(median||1)),10,1][layer]+' (saturated)':'<span style="color:#58afc4">●</span> Clear　🟠 Candidate　🔴 Zero / flat　🟣 Missing / invalid')+' · Select a cell'+(mw<w||mh<h?' · Maximum per display cell':'')
 }
 function locate(e){
  const rect=el('Map').getBoundingClientRect()
  return lookup[Math.floor((e.clientX-rect.left)*mw/rect.width)+mw*Math.floor((e.clientY-rect.top)*mh/rect.height)]
 }
 el('Map').onclick=e=>{const j=locate(e);if(j>=0)select(j)}
 el('Map').onmousemove=e=>{const r=rows[locate(e)];el('Map').title=r?'Trace '+r.trace+' · RMS '+fmt(r.rms)+' · '+(names(r)||'Clear'):''}
 el('Layer').onchange=map
 function select(j){
  chosen=j
  const cellX=volume?X.indexOf(rows[j].crossline):j%w
  const cellY=volume?Y.indexOf(rows[j].inline):Math.floor(j/w)
  el('Mark').style.left=(cellX+.5)*100/w+'%'
  el('Mark').style.top=(cellY+.5)*100/h+'%'
  const r=rows[j],c=el('Wave').getContext('2d')
  el('Trace').textContent='Trace '+num(r.trace)+(volume?' · IL '+r.inline+' / XL '+r.crossline:'')
  el('Detail').textContent='RMS '+fmt(r.rms)+' · Peak '+fmt(r.peak)+' · '+(names(r)||'No flags')
  c.clearRect(0,0,960,384)
  c.strokeStyle='#2a4259';c.lineWidth=2
  c.beginPath()
  for(let i=0;i<=8;i++){c.moveTo(16+i*116,20);c.lineTo(16+i*116,344)}
  for(let y=22;y<=342;y+=80){c.moveTo(16,y);c.lineTo(944,y)}
  c.stroke()
  if(el('Plot').selectedIndex){
   const length=r.valid
   if(length<8||length>1048576||r.missing||timingIssue){
    el('Detail').textContent='Spectrum requires 8–1,048,576 finite samples and consistent timing.'
    return
   }
   const size=2**Math.ceil(Math.log2(length)),real=new Float64Array(size),imag=new Float64Array(size)
   let mean=0
   for(let k=0;k<length;k++)mean+=D.values[j*n+lo+k]
   for(let k=0;k<length;k++)real[k]=(D.values[j*n+lo+k]-mean/length)*(.5-.5*Math.cos(2*Math.PI*k/(length-1)))
   fft(real,imag)
   let peak=0,bin=0
   for(let k=0;k<=size/2;k++){
    real[k]=Math.hypot(real[k],imag[k])
    if(k&&real[k]>peak){peak=real[k];bin=k}
   }
   const scale=D.depthStep?1/Math.abs(D.depthStep):D.dt?1000/traceStep(j):1
   const unit=D.depthStep?' cycles/m':D.dt?' Hz':' cycles/sample'
   c.strokeStyle='#71baff';c.lineWidth=2.5;c.beginPath()
   for(let k=0;k<=size/2;k++)c.lineTo(16+1856*k/size,342-310*Math.min(1,real[k]/(peak||1)))
   c.stroke()
   c.fillStyle='#adc4d7';c.font='23px monospace'
   const end=fmt(scale/2)+unit
   c.fillText('0',16,375);c.fillText(end,944-c.measureText(end).width,375)
   el('Detail').textContent=(peak?'Peak '+fmt(bin*scale/size)+unit:'No AC energy')+' · Mean removed · Hann window · Relative magnitude'
   return
  }
  c.fillStyle='#adc4d7';c.font='23px monospace';c.fillText(lo,16,375);c.fillText(hi,944-c.measureText(hi).width,375)
  c.strokeStyle='#62e1ce';c.lineWidth=2.4;c.beginPath()
  let pen=false
  for(let z=lo;z<=hi&&z<lo+r.valid+r.missing;z++){
   const v=D.values[j*n+z],x=16+928*(z-lo)/Math.max(1,hi-lo),y=182-157*v/(r.peak||1)
   if(!Number.isFinite(v)){pen=false;continue}
   if(pen)c.lineTo(x,y)
   else{c.moveTo(x,y);c.fillRect(x-2,y-2,4,4)}
   pen=true
  }
  c.stroke()
  for(const tr of el('Rows').children)tr.classList.toggle('chosen',+tr.dataset.j===j)
 }
 function tablePage(){
  const list=el('Rows')
  list.replaceChildren()
  for(const j of ids.slice(page,page+50)){
   const r=rows[j],tr=list.insertRow()
   tr.dataset.j=j
   tr.insertCell().innerHTML='<button>'+r.trace+'</button>'
   for(const x of [r.inline??'—',r.crossline??'—',r.valid,fmt(r.rms),fmt(r.peak),fmt(r.crest),fmt(r.dc),names(r)||'Clear'])tr.insertCell().textContent=x
   tr.onclick=()=>select(j)
  }
  el('Range').textContent=ids.length?(page+1)+'–'+Math.min(ids.length,page+50)+' of '+num(ids.length):'No matches'
  el('Back').disabled=!page;el('Next').disabled=page+50>=ids.length
  list.closest('.scroll').scrollTop=0
  select(ids[page]??chosen??0)
 }
 function filter(){
  const f=+el('Filter').value,s=el('Sort').selectedIndex
  ids=[]
  rows.forEach((r,j)=>{if(f===-2||(f===-1?r.mask:r.mask&(1<<f)))ids.push(j)})
  if(s){
   const key=r=>s===3?r.crest:s===2&&r.rms!=null?-r.rms:r.rms
   ids.sort((a,b)=>(key(rows[b])??-Infinity)-(key(rows[a])??-Infinity))
  }
  page=0;tablePage()
 }
 el('Plot').onchange=()=>select(chosen)
 el('Sort').onchange=el('Filter').onchange=filter
 el('Back').onclick=()=>{page-=50;tablePage()}
 el('Next').onclick=()=>{page+=50;tablePage()}
 el('Open').onclick=()=>{
  box.close()
  if(D===source){linkTrace(chosen);switchTab(5)}
 }
 el('Csv').onclick=()=>{
  const lines=['trace,inline,crossline,finite,nonfinite,rms,peak,crest,dc_over_rms,first,last,ratio,median_rms,flags\n']
  for(const r of rows)lines.push([r.trace,r.inline,r.crossline,r.valid,r.missing,r.rms,r.peak,r.crest,r.dc,lo,hi,ratio,median,names(r)].join(',')+'\n')
  download(new Blob(lines,{type:'text/csv'}),'Seis3D-signal.csv')
 }
 el('Json').onclick=()=>{
  const data={schema:'seis3d.signal.v1',utc:new Date().toISOString(),scope,source:'loaded original',count,samplesPerTrace:n,first:lo,last:hi,ratio,median,criteria:box.querySelector('details').lastChild.textContent,counts:Object.fromEntries(rules.map((s,i)=>[s,counts[i]])),findings:rows.filter(r=>r.mask).map(r=>({...r,flags:names(r)}))}
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),'Seis3D-signal.json')
 }
 el('Run').onclick=run
 run()
}
