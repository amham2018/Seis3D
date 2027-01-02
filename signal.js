// Seis3D · Trace diagnostics. Always measure the loaded source, independent of display gain.
// Demean finite gates, use a symmetric Hann and retain positive frequencies.
// Count conjugate pairs once with double weight, except at Nyquist.
function signalSpectrum(values,first,length,rate,band,work){
 const size=2**Math.ceil(Math.log2(length)),last=size/2,step=rate/size
 if(work.real?.length!==size){
  work.real=new Float64Array(size)
  work.imag=new Float64Array(size)
 }
 if(work.weights?.length!==length)
  work.weights=Float64Array.from({length},(_,k)=>.5-.5*Math.cos(2*Math.PI*k/(length-1)))
 const {real,imag,weights}=work
 let sum=0
 for(let i=0;i<length;i++)sum+=values[first+i]
 for(let i=0;i<length;i++)real[i]=(values[first+i]-sum/length)*weights[i]
 real.fill(0,length);imag.fill(0)
 fft(real,imag)
 let peak=0,bin=0,power=0,inside=0
 real[0]=0
 for(let k=1;k<=last;k++){
  const sq=real[k]**2+imag[k]**2
  real[k]=Math.sqrt(sq)
  if(real[k]>peak){peak=real[k];bin=k}
  const weight=k===last?sq:2*sq
  power+=weight
  if(band&&k>=band.firstBin&&k<=band.lastBin)inside+=weight
 }
 return {real,peak,frequency:peak?bin*step:null,percent:power&&band?Math.min(100,100*inside/power):null,last,step}
}
function signalReview(){
 if(!D?.values||D.preview)return say('Load sample data before running signal diagnostics.')
 const source=D,box=document.createElement('dialog')
 const rate=D.depthStep?1/Math.abs(D.depthStep):D.dt?1000/D.dt:1
 const unit=D.depthStep?'cycles/m':D.dt?'Hz':'cycles/sample'
 const work={}
 box.id='signalDesk'
 box.setAttribute('aria-label','Signal diagnostics')
 box.innerHTML=`<style>
 #signalDesk{width:min(1320px,97vw);max-width:none;height:min(890px,96dvh);max-height:none;padding:0;border:1px solid var(--edge);border-radius:4px;background:var(--bg);color:var(--ink);font:var(--type)/1.4 var(--ui);overflow:auto;font-variant-numeric:tabular-nums}
 #signalDesk::backdrop{background:#06101d99}
 #signalDesk *{box-sizing:border-box}
 #signalDesk .band{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 #signalDesk .topline{padding:6px 12px;background:var(--panel);border-bottom:1px solid var(--edge);position:sticky;top:0;z-index:2}
 #signalDesk strong{font-size:1.1em}
 #signalDesk .spacer{flex:1}
 #signalDesk .subtle{color:var(--mut);font-size:var(--minor);line-height:1.4}
 #signalDesk .primary{background:var(--a);color:var(--on);font-weight:650;border-color:transparent}
 #signalDesk .body{padding:8px 12px}
 #signalDesk #sdScope{margin:0 0 6px;overflow-wrap:anywhere}
 #signalDesk #sdControls{padding:6px 0;border-block:1px solid var(--line);gap:6px 12px}
 #signalDesk label{display:inline-flex;align-items:center;gap:6px}
 #signalDesk input[type=number]{width:6em;text-align:right}
 #signalDesk #sdBandFields{display:flex;gap:8px;align-items:center}
 #signalDesk .stats{display:flex;flex-wrap:wrap;gap:6px 22px;padding:7px 0}
 #signalDesk .stats b{margin-left:8px;color:var(--ink)}
 #signalDesk .pair{display:grid;gap:1px;grid-template-columns:1.1fr 1fr;background:var(--edge);border:1px solid var(--edge);margin-bottom:8px}
 #signalDesk .tile{min-width:0;background:var(--panel);padding:6px 10px}
 #signalDesk .plot{position:relative;margin-block:6px}
 #signalDesk canvas{display:block;position:static;width:100%;height:clamp(175px,29vh,350px);background:var(--bg)}
 #signalDesk #sdMap{cursor:crosshair;image-rendering:pixelated}
 #signalDesk #sdMap:focus-visible{outline:2px solid var(--a)}
 #signalDesk #sdMark{position:absolute;width:11px;height:11px;border-radius:100%;border:2px solid white;box-shadow:0 0 0 2px #0b1524;transform:translate(-50%,-50%);pointer-events:none}
 #signalDesk .scroll{height:clamp(134px,calc(62dvh - 298px),300px);overflow:auto;border:1px solid var(--line);margin:6px 0}
 #signalDesk table{width:100%;font:var(--minor) var(--digits);border-collapse:collapse;white-space:nowrap}
 #signalDesk td,#signalDesk th{text-align:right;padding:4px 9px;border-bottom:1px solid var(--line);color:var(--ink)}
 #signalDesk td button{min-height:0;padding:1px 8px;font:inherit}
 #signalDesk th{position:sticky;top:0;background:var(--panel);font:600 var(--minor) var(--ui);color:var(--mut)}
 #signalDesk td:last-child{text-align:left}
 #signalDesk tbody tr{cursor:pointer}
 #signalDesk tbody tr:hover{background:var(--hover)}
 #signalDesk .chosen{background:var(--tint);box-shadow:inset 3px 0 var(--a)}
 #signalDesk details{line-height:1.6}
 #signalDesk progress{width:100%;accent-color:var(--a)}
 #signalDesk #sdStatus{color:var(--a)}
 #signalDesk #sdLegend i{display:inline-block;width:9px;height:9px;margin-inline:5px 3px}
 @media(max-width:850px){#signalDesk .pair{grid-template-columns:minmax(0,1fr)}}
 </style>
 <div class="band topline"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="var(--a)" stroke-width="2"><path d="M1 14H6L9 7L13 23L17 3L21 17L23 14H27"/></svg><strong>Signal diagnostics</strong><span class=spacer></span><button id=sdCsv disabled>Trace CSV</button><button id=sdJson disabled>Review JSON</button><button id=sdClose>Close</button></div>
 <div class=body><div class=subtle id=sdScope></div>
 <div class=band id=sdControls><label>First sample <input type=number id=sdLo min=0 value=0></label><label>Last <input type=number id=sdHi min=0 value="${D.n-1}"></label>
 <label>RMS ratio <select id=sdRatio><option>3</option><option selected>5</option><option>10</option></select> ×</label>
 <label><input type=checkbox id=sdBand>Band power</label>
 <div id=sdBandFields><input aria-label="Lower frequency" type=number step=any min=0 id=sdFrom value="${+(rate*.04).toPrecision(8)}">
 to <input aria-label="Upper frequency" type=number step=any min=0 id=sdTo value="${+(rate*.16).toPrecision(8)}">${unit}</div>
 <button class=primary id=sdRun>Run analysis</button><span id=sdStatus role=status class=subtle></span></div>
 <div id=sdBandNote class=subtle></div>
 <progress id=sdProgress value=0 max=1></progress>
 <div id=sdResults hidden><div class=stats id=sdStats></div>
 <div class=pair><div class=tile><div class=band><b id=sdGrid></b><span class=spacer></span><select id=sdLayer aria-label="Map layer"><option>Findings</option><option>RMS amplitude</option><option>Peak / RMS</option><option>|DC| / RMS</option><option disabled>Band power (%)</option></select></div>
 <div class=plot><canvas id=sdMap tabindex=0 aria-label="Trace map. Arrow keys move between cells."></canvas><i id=sdMark></i></div><div class=subtle id=sdLegend></div></div>
 <div class=tile><div class=band><b id=sdTrace></b><span class=spacer></span><select id=sdPlot aria-label="Trace chart"><option>Waveform</option><option>Spectrum</option></select><button id=sdOpen>Open trace</button></div><div class=plot><canvas id=sdWave aria-label="Selected trace"></canvas></div><div id=sdDetail class=subtle></div></div></div>
 <div class=band><b>Trace review</b><select id=sdFilter aria-label="Filter by finding"></select><select id=sdSort aria-label="Sort traces"><option>File order</option><option>Highest RMS</option><option>Lowest RMS</option><option>Largest crest factor</option><option disabled>Highest band power</option><option disabled>Lowest band power</option></select><span class=spacer></span><span id=sdRange class=subtle></span><button id=sdBack>Previous</button><button id=sdNext>Next</button></div>
 <div class=scroll><table><thead><tr><th>Trace</th><th>Inline</th><th>Crossline</th><th>Finite</th><th>RMS</th><th>Peak</th><th>Crest</th><th>DC / RMS</th><th id=sdBandColumn>Band %</th><th>Findings</th></tr></thead><tbody id=sdRows></tbody></table></div>
 <details><summary>Methods and limits</summary>All original loaded traces, independent of selection and processing. Sample indices start at zero. Band power is the percentage of non-DC one-sided FFT power after mean removal, a symmetric Hann window and zero padding to the next power of two. Count positive bins twice except Nyquist. Include bin centers at both limits. Incomplete gates and zero power have no percentage. Compare like sampling and gate lengths. RMS and mean use finite samples in the inclusive gate. Reference RMS is the median of positive, fully finite trace RMS values. High and low limits multiply and divide that reference by the selected ratio. Crest = absolute peak / RMS. Spike candidates exceed 8. DC candidates have |mean| / RMS above 0.35. A repeated extreme requires four consecutive identical nonzero values at the absolute peak. Flat and zero flags require complete finite data. Short gates, mutes, varying gain and geology can affect these tests. Review candidates against the survey specification. Map cells show traces, with no spatial interpolation. Blank cells have no trace. CSV includes every assessed trace. JSON includes settings, counts and flagged traces.</details></div></div>`
 document.body.append(box)
 const el=id=>box.querySelector('#sd'+id)
 box.onclose=()=>box.remove()
 box.onkeydown=e=>e.stopPropagation()
 el('Close').onclick=()=>box.close()
 box.showModal()
 const count=D.count,n=D.n,fmt=x=>Number.isFinite(x)?Number(x.toPrecision(4)).toString():'—'
 const num=x=>x.toLocaleString('en-US')
 const scope=(D.demo?'Synthetic':D.region?'Extract · source trace IDs':isWindow()?'Loaded window of '+num(D.total):'Loaded dataset')+' · '+D.name+(D.options?.exchange?.dataset?' · '+D.options.exchange.dataset:'')+' · '+num(count)+' traces × '+num(n)+' samples'
 el('Scope').textContent=scope+' · All loaded originals · Zero-based samples'
 const rules=['Outside gate','Non-finite','Zero signal','Flat','Low RMS','High RMS','Spike','DC bias','Repeated peak']
 let band,rows,lo,hi,ratio,median,counts,chosen,ids,page,cells,w,h,busy=false
 const names=r=>rules.filter((_,i)=>r.mask&(1<<i)).join(' · ')
 function invalidate(){
  el('From').disabled=el('To').disabled=!el('Band').checked
  el('BandNote').textContent=''
  el('Progress').hidden=true
  el('Results').hidden=el('Csv').disabled=el('Json').disabled=true
  el('Status').textContent='Run analysis to update'
 }
 for(const id of ['Lo','Hi','Ratio','Band','From','To'])el(id).oninput=invalidate
 async function run(){
  if(busy)return
  invalidate()
  lo=el('Lo').valueAsNumber;hi=el('Hi').valueAsNumber;ratio=+el('Ratio').value
  if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo<0||hi<lo||hi>=n){
   el('Status').textContent='Choose an inclusive range from 0 to '+(n-1)
   return
  }
  band=null
  if(el('Band').checked){
   const length=hi-lo+1,from=el('From').valueAsNumber,to=el('To').valueAsNumber
   if(timingIssue||length<8||length>1048576){
    el('Status').textContent='Band power needs consistent sampling and 8–1,048,576 samples.'
    return
   }
   const size=2**Math.ceil(Math.log2(length)),step=rate/size
   if(!(from>=0&&to>=from&&to<=rate/2)){
    el('Status').textContent='Choose a band from 0 to '+(rate/2)+' '+unit+'.'
    return
   }
   const firstBin=Math.max(1,Math.ceil(from/step-1e-10)),lastBin=Math.min(size/2,Math.floor(to/step+1e-10))
   if(firstBin>lastBin){
    el('Status').textContent='No positive FFT bin in this band. Spacing '+fmt(step)+' '+unit+'.'
    return
   }
   band={unit,from,to,size,step,firstBin,lastBin,eligible:0,meanPercent:null}
   el('BandNote').textContent='Hann · Bins '+firstBin+'–'+lastBin+' · '+fmt(firstBin*step)+'–'+fmt(lastBin*step)+' '+unit+' · Spacing '+fmt(step)+' '+unit+' · DC excluded'
  }
  busy=true
  const lock=v=>{for(const key of ['Run','Lo','Hi','Ratio','Band','From','To'])el(key).disabled=v||(!band&&(key==='From'||key==='To'))}
  lock(true)
  el('Progress').value=0;el('Progress').hidden=false
  el('Status').textContent='Scanning…'
  rows=[];counts=rules.map(()=>0)
  const baseline=[]
  let bad=0,assessed=0,last=performance.now()
  try{
   for(let j=0;j<count;j++){
    if((band||(j&127)===0)&&performance.now()-last>25){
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
    let bandPercent=null
    if(band&&valid===hi-lo+1&&min!==max){
     bandPercent=signalSpectrum(D.values,j*n+lo,valid,rate,band,work).percent
     if(bandPercent!==null){
      band.eligible++
      band.meanPercent=band.eligible===1?bandPercent:band.meanPercent+(bandPercent-band.meanPercent)/band.eligible
     }
    }
    rows.push({bandPercent,trace:sourceId(j),inline:volume?val(j,20):null,crossline:volume?val(j,21):null,valid,missing,rms,peak:valid?peak:null,crest,dc,mask})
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
   el('BandColumn').hidden=!band
   el('Layer').options[4].disabled=el('Sort').options[4].disabled=el('Sort').options[5].disabled=!band
   if(!band&&el('Sort').selectedIndex>=4)el('Sort').selectedIndex=0
   if(!band&&el('Layer').selectedIndex===4)el('Layer').selectedIndex=0
   if(band){el('Layer').selectedIndex=4;el('Plot').selectedIndex=1}
   el('Stats').innerHTML=[['Traces to review',num(flagged)],['Median live RMS',fmt(median)],['Invalid samples',num(bad)],['Samples assessed',num(assessed)],
    ...(band?[['Band traces',num(band.eligible)],['Mean band power',band.eligible?fmt(band.meanPercent)+'%':'—']]:[])].map(([k,v])=>'<span class=subtle>'+k+'<b>'+v+'</b></span>').join('')
   el('Filter').replaceChildren(new Option('All traces','-2'),new Option('Flagged ('+flagged+')','-1'),...rules.map((s,i)=>new Option(s+' ('+counts[i]+')',i)))
   el('Filter').value=flagged&&!band?'-1':'-2'
   el('Results').hidden=el('Csv').disabled=el('Json').disabled=false
   el('Status').textContent='Complete · '+num(count)+' traces'
   el('Progress').hidden=true
   w=volume?X.length:Math.min(512,Math.ceil(Math.sqrt(count*2.5)))
   h=volume?Y.length:Math.ceil(count/w)
   cells=volume?G:Int32Array.from({length:w*h},(_,j)=>j<count?j:-1)
   el('Grid').textContent=volume?'Inline ↓  ×  Crossline →  ·  Grid index':'File order · '+w+' per row'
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
   const score=layer===4?(r.bandPercent===null?-1:r.bandPercent/100):!layer?level:layer===1?Math.min(1,(r.rms||0)/((median||1)*2)):layer===2?Math.min(1,r.crest/10):Math.abs(r.dc)
   if(score<0){
    if(lookup[k]<0){lookup[k]=j;pic.data.set([134,143,157,255],k*4)}
    continue
   }
   if(score<=scores[k])continue
   scores[k]=score;lookup[k]=j
   const c=layer?[28+210*score,57+159*Math.sqrt(score),99+110*Math.sin(score*Math.PI)]:colors[level]
   pic.data.set([...c,255],k*4)
  }
  ctx.putImageData(pic,0,0)
  el('Legend').innerHTML=(layer?'<span style="display:inline-block;width:90px;height:9px;background:linear-gradient(90deg,#1c3963,#5089b1,#85a9d1,#babeB1,#eed863)"></span> 0 – '+[0,fmt(2*(median||1)),10,1,'100%'][layer]+(layer===4?' · Gray = excluded':' (saturated)'):
   colors.map((v,i)=>'<i style="background:rgb('+v.join()+')"></i>'+['Clear','Candidate','Zero / flat','Missing / invalid'][i]).join(''))+' · Select a cell'+(mw<w||mh<h?' · Maximum per display cell':'')
 }
 function locate(e){
  const rect=el('Map').getBoundingClientRect()
  return lookup[Math.floor((e.clientX-rect.left)*mw/rect.width)+mw*Math.floor((e.clientY-rect.top)*mh/rect.height)]
 }
 function reveal(j){
  if(j<0||j==null)return
  if(!ids.includes(j)){el('Filter').value='-2';filter()}
  page=Math.floor(ids.indexOf(j)/50)*50
  tablePage(j)
  el('Rows').querySelector('.chosen')?.scrollIntoView({block:'nearest'})
 }
 el('Map').onclick=e=>reveal(locate(e))
 el('Map').onkeydown=e=>{
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-w,ArrowDown:w}[e.key]
  if(!step)return
  e.preventDefault()
  const start=volume?Y.indexOf(rows[chosen].inline)*w+X.indexOf(rows[chosen].crossline):chosen
  for(let i=start+step;i>=0&&i<cells.length;i+=step){
   if(Math.abs(step)===1&&w>1&&Math.floor(i/w)!==Math.floor(start/w))break
   if(cells[i]>=0)return reveal(cells[i])
  }
 }
 el('Map').onmousemove=e=>{const r=rows[locate(e)];el('Map').title=r?'Trace '+r.trace+' · RMS '+fmt(r.rms)+(band?(r.bandPercent===null?' · Band excluded':' · Band '+fmt(r.bandPercent)+'%'):'')+' · '+(names(r)||'Clear'):''}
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
  for(const tr of el('Rows').children)tr.classList.toggle('chosen',+tr.dataset.j===j)
  const canvas=el('Wave'),width=canvas.clientWidth,height=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1)
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)
  c.scale(dpr,dpr)
  const left=58,right=width-12,top=14,bottom=height-28,spectrum=el('Plot').selectedIndex
  const length=r.valid+r.missing
  const position=k=>left+(right-left)*k
  let spec=null
  if(spectrum){
   if(band&&(length!==hi-lo+1||r.missing)){
    el('Detail').textContent='Band power needs a complete, finite gate.'
    return
   }
   if(length<8||length>1048576||r.missing||timingIssue){
    el('Detail').textContent='Spectrum requires 8–1,048,576 finite samples and consistent timing.'
    return
   }
   spec=signalSpectrum(source.values,j*n+lo,length,rate,band,work)
   if(band){
    c.fillStyle=getComputedStyle(box).getPropertyValue('--tint')
    const a=position((band.firstBin-.5)/spec.last),b=position(Math.min(1,(band.lastBin+.5)/spec.last))
    c.fillRect(a,top,b-a,bottom-top)
   }
  }
  const vmin=spectrum?0:-(r.peak||1),vmax=spectrum?1:r.peak||1
  const py=v=>bottom-(bottom-top)*(v-vmin)/(vmax-vmin)
  c.font='12px system-ui'
  const ticks=Math.max(1,Math.min(spectrum?spec.last:hi-lo,Math.floor((right-left)/82)))
  const vertical=timingIssue?'sample':source.depthStep?'m':source.dt?'ms':'sample'
  const coord=k=>vertical==='sample'?k:(source.depthOrigin??originTime)+k*(source.depthStep||source.dt)
  for(let i=0;i<=ticks;i++){
   const k=spectrum?rate*i/(2*ticks):lo+Math.round((hi-lo)*i/ticks)
   const x=position(spectrum?i/ticks:(k-lo)/Math.max(1,hi-lo))
   c.fillStyle=gridInk;c.fillRect(x,top,1,bottom-top)
   c.textAlign=!i?'left':i===ticks?'right':'center';c.fillStyle=theme[5]
   c.fillText(spectrum?fmt(k):String(+coord(k).toPrecision(8)),x,height-8,74)
  }
  c.textAlign='right'
  c.fillText(spectrum?unit:vertical,left-6,height-8,50)
  for(let i=0;i<=4;i++){
   const v=vmin+(vmax-vmin)*i/4,y=py(v)
   c.fillStyle=gridInk;c.fillRect(left,y,right-left,1)
   c.fillStyle=theme[5];c.fillText(fmt(v),left-6,y+4,50)
  }
  c.strokeStyle=theme[6];c.lineWidth=1.5;c.beginPath()
  if(spec){
   for(let k=0;k<=spec.last;k++)c.lineTo(position(k/spec.last),py(spec.real[k]/(spec.peak||1)))
   c.stroke()
   el('Detail').textContent=(spec.peak?'Peak '+fmt(spec.frequency)+' '+unit:'No AC energy')+' · Hann · Relative magnitude'+
    (band?(r.bandPercent===null?' · Band excluded':' · Band power '+fmt(r.bandPercent)+'%'):' · DC excluded')
  }else{
   let pen=false
   for(let k=0;k<length;k++){
    const v=source.values[j*n+lo+k],x=position(k/Math.max(1,hi-lo))
    if(!Number.isFinite(v)){pen=false;continue}
    if(pen)c.lineTo(x,py(v))
    else{c.moveTo(x,py(v));c.fillStyle=theme[6];c.fillRect(x-1,py(v)-1,2,2)}
    pen=true
   }
   c.stroke()
  }
 }
 const resize=new ResizeObserver(()=>{if(box.open&&!busy&&chosen!=null&&!el('Results').hidden)select(chosen)})
 resize.observe(el('Wave'))
 box.addEventListener('close',()=>resize.disconnect(),{once:true})
 function tablePage(target){
  const list=el('Rows')
  list.replaceChildren()
  for(const j of ids.slice(page,page+50)){
   const r=rows[j],tr=list.insertRow()
   tr.dataset.j=j
   tr.insertCell().innerHTML='<button>'+r.trace+'</button>'
   for(const x of [r.inline??'—',r.crossline??'—',r.valid,fmt(r.rms),fmt(r.peak),fmt(r.crest),fmt(r.dc),...(band?[fmt(r.bandPercent)]:[]),names(r)||'Clear'])tr.insertCell().textContent=x
   tr.onclick=()=>select(j)
  }
  el('Range').textContent=ids.length?(page+1)+'–'+Math.min(ids.length,page+50)+' of '+num(ids.length):'No matches'
  el('Open').disabled=!ids.length
  el('Back').disabled=!page;el('Next').disabled=page+50>=ids.length
  list.closest('.scroll').scrollTop=0
  select(target??ids[page]??chosen??0)
 }
 function filter(){
  const f=+el('Filter').value,s=el('Sort').selectedIndex
  ids=[]
  rows.forEach((r,j)=>{if(f===-2||(f===-1?r.mask:r.mask&(1<<f)))ids.push(j)})
  if(s){
   const key=r=>s>=4?(r.bandPercent===null?null:s===5?-r.bandPercent:r.bandPercent):s===3?r.crest:s===2&&r.rms!=null?-r.rms:r.rms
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
  const lines=['trace,inline,crossline,finite,nonfinite,rms,peak,crest,dc_over_rms,first,last,ratio,median_rms,flags'+(band?',band_percent,band_from,band_to,band_unit,first_bin,last_bin,bin_spacing':'')+'\n']
  for(const r of rows)lines.push([r.trace,r.inline,r.crossline,r.valid,r.missing,r.rms,r.peak,r.crest,r.dc,lo,hi,ratio,median,names(r),...(band?[r.bandPercent,band.from,band.to,band.unit,band.firstBin,band.lastBin,band.step]:[])].join(',')+'\n')
  download(new Blob(lines,{type:'text/csv'}),'Seis3D-signal.csv')
 }
 el('Json').onclick=()=>{
  const data={schema:'seis3d.signal.v1',utc:new Date().toISOString(),scope,source:'loaded original',count,samplesPerTrace:n,first:lo,last:hi,ratio,median,band,criteria:box.querySelector('details').lastChild.textContent,counts:Object.fromEntries(rules.map((s,i)=>[s,counts[i]])),findings:rows.filter(r=>r.mask).map(r=>({...r,flags:names(r)}))}
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),'Seis3D-signal.json')
 }
 el('Run').onclick=run
 run()
}
