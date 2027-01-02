// Constant-velocity CMP analysis. Times and signed corrections in ms, offsets in m.
'use strict'
function cmpReference(){
 const n=551,dt=2,start=40,traces=[]
 for(let i=0;i<41;i++){
  const offset=(i-20)*50,shift=((i*7)%13-6)*2
  const values=new Float32Array(n)
  for(const [t0,amp] of [[270,-0.48],[480,1],[655,0.38],[850,-0.82],[995,0.56]]){
   const arrival=Math.hypot(t0,offset*1000/2200)-shift
   for(let k=0;k<n;k++){
    const u=(start+k*dt-arrival)*Math.PI*0.027
    values[k]+=amp*(1-2*u*u)*Math.exp(-u*u)
   }
  }
  traces.push({id:i+1,offset,shift,values})
 }
 return {source:'model',cdp:1,n,dt,start,traces}
}
function cmpLoaded(cdp){
 if(!D.bin||D.demo||D.shape||D.preview||D.region||D.offset||D.sourceIds||D.total!==D.count||
    D.variable||timingIssue||!D.dt||D.options?.interval||D.depthStep||originTime<0||
    new DataView(D.bin).getUint16(54,D.little)!==1||headerMode(D)!=='Acquisition')
  throw Error('Requires complete acquisition SEG-Y in metres with uniform, unmodified timing and nonnegative delay.')
 if(!Number.isInteger(cdp)||cdp<=0)throw Error('Enter a positive CDP from trace byte 21.')
 const {n,dt}=D,traces=[]
 for(let j=0;j<D.count;j++){
  if(raw(j,21)!==cdp)continue
  if(traces.length>=256||n>8192)throw Error('Limit of 256 traces and 8192 samples per trace.')
  if(raw(j,115,2)!==n||Math.abs(raw(j,117,2)-dt*1000)>1e-6||
     ![0,1].includes(raw(j,29,2)))throw Error('Verify trace length, sample interval and live seismic trace codes 0 or 1.')
  const values=D.values.subarray(j*n,(j+1)*n)
  if(!values.every(Number.isFinite)||!values.some(x=>x!==0))throw Error('Exclude dead or nonfinite traces before analysis.')
  traces.push({id:j+1,offset:raw(j,37),shift:0,values})
 }
 if(traces.length<3||new Set(traces.map(t=>Math.abs(t.offset))).size<3||n<3)
  throw Error('Need at least three distinct absolute offsets and three samples for this CDP.')
 traces.sort((a,b)=>a.offset-b.offset||a.id-b.id)
 return {source:'segy',cdp,n,dt,start:originTime,traces}
}
function cmpScan(g,p){
 const {n,start,dt,traces}=g
 const {low,high,step,stretch,radius,shifts}=p
 const count=1+(high-low)/step
 if(![low,high,step,count,radius].every(Number.isInteger)||low<1||high>100000||step<1||
    count<2||count>301||radius<0||radius>100||!Number.isFinite(stretch)||stretch<0||stretch>500)
  throw Error('Use 2–301 evenly spaced integer velocities within 1–100000 m/s, 0–500% stretch and 0–100 gate samples per side.')
 if(count*n*traces.length>16000000)throw Error('Reduce trial velocities to stay under 16 million sample evaluations.')
 if(!Array.isArray(shifts)||shifts.length!==traces.length||shifts.some(s=>!Number.isFinite(s)||Math.abs(s)>1000))
  throw Error('One signed correction per trace is required within ±1000 ms.')
 // Positive static delays the input event, so sample the original earlier.
 // Combine the static and moveout into one resampling operation.
 function sample(i,k,v){
  const t=start+k*dt,{offset,values}=traces[i]
  const tx=Math.sqrt(t*t+(1000*offset/v)**2)
  if(tx>t*(1+stretch/100)+1e-10)return NaN
  const u=(tx-shifts[i]-start)/dt
  if(u < -1e-9||u>n-1+1e-9)return NaN
  const z=Math.max(0,Math.min(u,n-1)),j=Math.floor(z)
  return values[j]+(z-j)*(values[Math.min(n-1,j+1)]-values[j])
 }
 // Reject effectively silent times before picking. Coherence in tiny wavelet
 // tails can be very high even though no usable reflection is present.
 let peak=0
 for(const trace of traces)for(const a of trace.values)peak=Math.max(peak,Math.abs(a))
 const floorPower=(peak*1e-5)**2
 const scan=new Float64Array(count*n).fill(NaN)
 const numerator=new Float64Array(n),denominator=new Float64Array(n)
 for(let c=0;c<count;c++){
  for(let k=0;k<n;k++){
   let sum=0,squares=0,m=0
   for(let i=0;i<traces.length;i++){
    const a=sample(i,k,low+c*step)
    if(!Number.isFinite(a))continue
    sum+=a;squares+=a*a;m++
   }
   const live=m>=3&&squares>m*floorPower
   numerator[k]=live?sum*sum:0
   denominator[k]=live?m*squares:0
  }
  // Direct window sums avoid subtracting nearly equal cumulative energies.
  for(let k=0;k<n;k++){
   let a=0,b=0
   for(let j=Math.max(0,k-radius);j<=Math.min(n-1,k+radius);j++){a+=numerator[j];b+=denominator[j]}
   if(b>0&&denominator[k]>0)scan[c*n+k]=Math.min(1,a/b)
  }
 }
 function correct(v){
  const out=new Float64Array(n*traces.length),stack=[],fold=[]
  for(let k=0;k<n;k++){
   let sum=0,m=0
   for(let i=0;i<traces.length;i++){
    const a=sample(i,k,v)
    out[i*n+k]=a
    if(Number.isFinite(a)){sum+=a;m++}
   }
   stack.push(m?sum/m:null);fold.push(m)
  }
  return {out,stack,fold}
 }
 return {count,scan,correct,peak}
}
async function cmpIdentity(g){
 if(!globalThis.crypto?.subtle)throw Error('Use localhost or HTTPS for verified flow replay.')
 const words=new Float64Array(4+(g.n+2)*g.traces.length)
 words.set([g.cdp,g.start,g.dt,g.n])
 let j=4
 for(const t of g.traces){
  words[j++]=t.id;words[j++]=t.offset;words.set(t.values,j);j+=g.n
 }
 const digest=await crypto.subtle.digest('SHA-256',words)
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
}

function cmpPanel(){
 const cdp=D.bin&&!D.demo&&!D.shape&&D.count&&!D.preview?raw(Math.max(0,Math.min(trace,D.count-1)),21):0
 panel('CMP velocity analysis and stack',`<div id=cmpDesk>
 <div class=row>
 <label>Input <select id=cmpSource><option>Reference CMP</option><option>Loaded SEG-Y</option></select></label>
 <label>CDP <input id=cmpCdp type=number value="${cdp||1}" disabled></label>
 <button id=cmpRead>Read gather</button><span id=cmpMeta></span>
 <button id=cmpReplay class=push>Replay JSON…</button><input id=cmpFile hidden type=file accept=".json">
 <button id=cmpSave disabled>Save flow + stack</button></div>
 <div class=row id=cmpParams>
 <label>From (m/s) <input id=cmpLow type=number value=1400></label>
 <label>To <input id=cmpHigh type=number value=3000></label>
 <label>Step <input id=cmpStep type=number value=20></label>
 <label>Gate ± samples <input id=cmpRadius type=number value=6></label>
 <label>Stretch % <input id=cmpStretch type=number value=50></label>
 <button id=cmpRun class=primary>Scan</button></div>
 <div id=cmpStatus role=status></div>
 <div id=cmpBody hidden>
 <div id=cmpPlots>
 <div id=cmpStatics><strong>Residual statics</strong>
 <div class=row><button id=cmpZero>Zero</button><button id=cmpReset>Reset</button></div>
 <div id=cmpScroll><table><thead><tr><th>Trace</th><th>m</th><th>Shift ms</th></tr></thead><tbody id=cmpRows></tbody></table></div></div>
 <div id=cmpFrame><canvas id=cmpChart aria-label="Input and NMO gathers, velocity semblance, stack and live fold. Use the numeric pick controls below."></canvas></div></div>
 <div class=row id=cmpPick>
 <label>Time (ms) <input type=number id=cmpTime step=any></label>
 <label>Velocity (m/s) <input type=number id=cmpVel></label>
 <button id=cmpApply>Apply pick</button><button id=cmpPeak>Peak at time</button><strong id=cmpResult></strong></div></div>
 <details><summary>Timing, mute and replay</summary>
 <p>Reference CMP uses five 27 Hz Ricker events at 2200 m/s with known residual statics. Loaded mode reads original traces matching byte 21 in the full file, ordered by signed offset at byte 37. Confirm common midpoint, live traces, units and header convention independently. Display filters and previous processing are ignored.</p>
 <p>Enter residual corrections only. Positive shifts delay events. No automatic header statics. Constant velocity applies across all times. Samples beyond the input or above the stretch limit are blank. Fold counts contributing traces. Stack is their mean. Semblance uses at least three live traces per contributing sample and RMS above 0.001% of the input peak. Grey spectrum cells are unavailable. Gate half-width counts samples on either side. Offset columns are equally spaced by trace rank. Pick by clicking the spectrum or enter a trial velocity. Peak searches only the chosen time. Inspect event energy and fold before accepting.</p>
 <p>JSON includes offsets, trace numbers, corrections and stack samples. Keep private. Replay requires the corresponding input. It checks the gather fingerprint and recomputes results locally.</p></details></div>`)
 const el=id=>$('cmp'+id),desk=el('Desk'),status=el('Status')
 const fields=['Low','High','Step','Radius','Stretch']
 const original=D
 let g,p,result,pick,curves,layout,revision=0
 function invalidate(message='Parameters changed. Scan again.'){
  revision++;result=null;curves=null;layout=null
  el('Save').disabled=el('Peak').disabled=el('Apply').disabled=true
  el('Result').textContent=''
  status.textContent=message
  el('Chart').width=1
 }
 function clear(){
  g=null;el('Body').hidden=true;el('Meta').textContent=''
  el('Cdp').disabled=!el('Source').selectedIndex
  invalidate('Choose Read gather to initialize the input and corrections.')
 }
 function read(input=null){
  clear()
  try{
   g=input||(el('Source').selectedIndex?cmpLoaded(el('Cdp').valueAsNumber):cmpReference())
   el('Meta').textContent=g.traces.length+' traces · '+g.n+' samples · '+g.dt+' ms · Start '+g.start+' ms'
   el('Rows').innerHTML=g.traces.map(t=>'<tr><td>'+t.id+'</td><td>'+t.offset+'</td><td><input type=number step=any aria-label="Shift ms for trace '+t.id+'" value="'+t.shift+'"></td></tr>').join('')
   el('Body').hidden=false
   el('Time').value=g.start+Math.floor((g.n-1)*0.4)*g.dt
   el('Vel').value=el('Low').value
   if(!input)run(true)
  }catch(e){invalidate(e.message)}
 }
 const shifts=()=>Array.from(el('Rows').querySelectorAll('input'))
 function run(auto=false){
  if(!g)return clear()
  invalidate()
  try{
   const [low,high,step,radius,stretch]=fields.map(id=>el(id).valueAsNumber)
   p={low,high,step,radius,stretch,shifts:shifts().map(node=>node.valueAsNumber)}
   result=cmpScan(g,p)
   el('Vel').step=step;el('Vel').min=low;el('Vel').max=high
   el('Apply').disabled=el('Peak').disabled=false
   choose(auto)
  }catch(e){invalidate(e.message)}
 }
 function choose(peak=false){
  if(!result)return
  const time=el('Time').valueAsNumber
  const k=time<g.start-1e-8||time>g.start+(g.n-1)*g.dt+1e-8?NaN:Math.round((time-g.start)/g.dt)
  const col=(el('Vel').valueAsNumber-p.low)/p.step
  let c=col
  if(peak&&Number.isInteger(k)&&k>=0&&k<g.n){
   let best=-1
   c=-1
   for(let i=0;i<result.count;i++){
    const a=result.scan[i*g.n+k]
    if(a>best){best=a;c=i}
   }
  }
  if(!Number.isInteger(k)||k<0||k>=g.n||!Number.isInteger(c)||c<0||c>=result.count){
   el('Save').disabled=true
   status.textContent='Enter an in-range time and trial velocity. Peak requires live energy and fold of three or more.'
   if(!curves){
    pick=null;curves={out:new Float64Array(g.n*g.traces.length).fill(NaN),
     fold:new Array(g.n).fill(0),stack:new Array(g.n).fill(null)}
    draw()
   }
   return
  }
  revision++;pick={k,c}
  const v=p.low+c*p.step,a=result.scan[c*g.n+k]
  el('Time').value=+(g.start+k*g.dt).toFixed(8);el('Vel').value=v
  curves=result.correct(v)
  el('Result').textContent='Semblance '+(Number.isFinite(a)?a.toFixed(4):'—')+'   ·   Fold '+curves.fold[k]+' / '+g.traces.length+'   ·   Stack '+(curves.stack[k]?.toPrecision(5)??'—')
  el('Save').disabled=false
  status.textContent=(g.source==='model'?'Synthetic · 2200 m/s reference':'Original SEG-Y · CDP '+g.cdp)+'   /   '+result.count+' trials   ·   Input → residual statics → constant velocity NMO → live mean stack'
  draw()
 }
 function draw(){
  if(!curves||!result||!desk.isConnected)return
  const canvas=el('Chart'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1
  if(!w||!h)return
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  const ctx=canvas.getContext('2d'),style=getComputedStyle(desk)
  ctx.scale(canvas.width/w,canvas.height/h)
  const ink=style.color,accent=style.getPropertyValue('--a')
  const top=46,height=h-top-30,n=g.n,m=g.traces.length
  const width=Math.floor((w-92)/3.55)
  const x=[55,55+width+9,55+2*(width+9),55+3*(width+9)]
  const stackW=w-x[3]-4
  const y=k=>top+(k+.5)*height/n
  const label=(s,u,v,align='center',bold=false)=>{
   ctx.fillStyle=ink;ctx.font=(bold?'600 ':'')+'12px system-ui';ctx.textAlign=align;ctx.fillText(s,u,v)
  }
  const clip=result.peak*.82||1
  const colors=[[13,28,53],[24,74,118],[14,141,155],[118,200,157],[254,215,102],[209,69,38]]
  function layer(i,columns,get){
   const img=document.createElement('canvas')
   img.width=columns;img.height=n
   const c=img.getContext('2d'),data=c.createImageData(columns,n)
   for(let col=0;col<columns;col++)for(let k=0;k<n;k++){
    const a=get(col,k),j=(k*columns+col)*4
    if(!Number.isFinite(a))continue
    if(i===2){
     const f=Math.max(0,Math.min(5,a*5)),s=Math.min(4,Math.floor(f))
     for(let l=0;l<3;l++)data.data[j+l]=colors[s][l]+(f-s)*(colors[s+1][l]-colors[s][l])
    }else{
     const v=Math.min(1,Math.abs(a)/clip)
     data.data[j]=247-v*(a>0?98:228)
     data.data[j+1]=248-v*(a>0?229:187)
     data.data[j+2]=249-v*(a>0?209:134)
    }
    data.data[j+3]=255
   }
   c.putImageData(data,0,0)
   ctx.fillStyle='#8995a2';ctx.fillRect(x[i],top,width,height)
   ctx.drawImage(img,x[i],top,width,height)
  }
  layer(0,m,(i,k)=>g.traces[i].values[k])
  layer(1,m,(i,k)=>curves.out[i*n+k])
  layer(2,result.count,(i,k)=>result.scan[i*n+k])
  layout={x,width,top,height}
  label('ms',45,35,'right',true)
  for(let i=0;i<3;i++){
   label(['Input · offset (m)','NMO · offset (m)','Semblance · m/s'][i],x[i]+width/2,15,'center',true)
   label(i===2?p.low:g.traces[0].offset,x[i],35,'left')
   label(i===2?p.high:g.traces[m-1].offset,x[i]+width,35,'right')
  }
  label('Stack',x[3]+stackW/2,15,'center',true)
  label('Fold 0–'+m,x[3]+stackW/2,35)
  ctx.fillStyle=accent;ctx.globalAlpha=.18
  for(let k=0;k<n;k++)ctx.fillRect(x[3],top+k*height/n,stackW*curves.fold[k]/m,height/n)
  ctx.globalAlpha=1
  ctx.strokeStyle=ink;ctx.lineWidth=1.25;ctx.beginPath()
  let pen=false
  curves.stack.forEach((a,k)=>{
   if(a===null){pen=false;return}
   const u=x[3]+stackW*(.5+.47*Math.max(-1,Math.min(1,a/clip)))
   if(pen)ctx.lineTo(u,y(k));else ctx.moveTo(u,y(k))
   pen=true
  })
  ctx.stroke()
  const interval=g.dt*(n-1)/Math.max(2,Math.floor(height/53))
  const power=10**Math.floor(Math.log10(interval))
  const tick=power*[1,2,5,10].find(a=>a*power>=interval)
  for(let t=Math.ceil(g.start/tick)*tick;t<=g.start+g.dt*(n-1);t+=tick){
   const v=y((t-g.start)/g.dt)
   label(+t.toFixed(4),46,v+4,'right')
   ctx.fillStyle='#61758955';ctx.fillRect(51,v,w-54,1)
  }
  if(pick){
   const u=x[2]+(pick.c+.5)*width/result.count
   const v=p.low+pick.c*p.step,t0=g.start+g.dt*pick.k
   ctx.save()
   ctx.beginPath();ctx.rect(55,top,w-55,height);ctx.clip()
   ctx.setLineDash([5,3]);ctx.strokeStyle='#111827';ctx.lineWidth=2
   ctx.beginPath()
   // Predicted input times include the inverse of each residual static.
   g.traces.forEach((t,i)=>{
    const time=Math.hypot(t0,t.offset*1000/v)-p.shifts[i]
    ctx.lineTo(x[0]+width*(i+.5)/m,y((time-g.start)/g.dt))
   })
   ctx.moveTo(x[1],y(pick.k));ctx.lineTo(w-4,y(pick.k))
   ctx.moveTo(u,top);ctx.lineTo(u,top+height);ctx.stroke()
   ctx.strokeStyle='#ffdd65';ctx.lineWidth=1;ctx.stroke()
   ctx.restore()
  }
  label('Blue −    /    Red +',x[0]+width/2,h-9)
  label('Grey · muted',x[1]+width/2,h-9)
  label('0',x[2],h-9,'left');label('1',x[2]+width,h-9,'right')
  colors.forEach(([r,g,b],i)=>{
   ctx.fillStyle='rgb('+r+','+g+','+b+')'
   ctx.fillRect(x[2]+16+i*(width-32)/6,h-18,(width-32)/6+0.5,9)
  })
  label('Live fold',x[3]+stackW/2,h-9)
 }
 el('Chart').onclick=e=>{
  if(!layout)return
  const {x,width,top,height}=layout,rect=e.currentTarget.getBoundingClientRect()
  const u=(e.clientX-rect.left)*e.currentTarget.clientWidth/rect.width,v=(e.clientY-rect.top)*e.currentTarget.clientHeight/rect.height
  if(u<x[2]||u>=x[2]+width||v<top||v>=top+height)return
  el('Time').value=g.start+g.dt*Math.floor((v-top)*g.n/height)
  el('Vel').value=p.low+p.step*Math.floor((u-x[2])*result.count/width)
  choose()
 }
 const observer=new ResizeObserver(()=>{if(!desk.isConnected)observer.disconnect();else draw()})
 observer.observe(el('Chart'))
 lab.addEventListener('close',()=>observer.disconnect(),{once:true})
 el('Source').onchange=el('Cdp').oninput=clear
 el('Read').onclick=()=>read()
 el('Params').oninput=el('Rows').oninput=()=>invalidate()
 el('Run').onclick=()=>run(true)
 el('Pick').oninput=()=>{revision++;el('Save').disabled=true;status.textContent='Pick pending. Apply to recalculate the stack.'}
 el('Apply').onclick=()=>choose()
 el('Peak').onclick=()=>choose(true)
 for(const id of ['Zero','Reset'])el(id).onclick=()=>{
  shifts().forEach((node,i)=>node.value=id==='Zero'?0:g.traces[i].shift)
  invalidate()
 }
 const current=ticket=>desk.isConnected&&lab.open&&D===original&&ticket===revision
 el('Save').onclick=async()=>{
  const ticket=revision
  try{
   const fingerprint=await cmpIdentity(g)
   if(!current(ticket))return
   const flow={schema:'seis3d.cmp.v1',source:g.source,cdp:g.cdp,fingerprint,n:g.n,startMs:g.start,dtMs:g.dt,
    traces:g.traces.map(t=>[t.id,t.offset]),parameters:p,sample:pick.k,velocity:p.low+pick.c*p.step,
    stack:curves.stack,fold:curves.fold}
   download(new Blob([JSON.stringify(flow)],{type:'application/json'}),'CMP-'+g.cdp+'.json')
  }catch(e){if(current(ticket))status.textContent=e.message}
 }
 el('Replay').onclick=()=>el('File').click()
 el('File').onchange=async()=>{
  const file=el('File').files[0]
  el('File').value=''
  if(!file)return
  const ticket=++revision
  try{
   if(file.size>1024*1024)throw Error('Flow exceeds 1 MiB.')
   const f=JSON.parse(await file.text())
   if(!current(ticket))return
   if(f?.schema!=='seis3d.cmp.v1'||!['model','segy'].includes(f.source))throw Error('Expected a CMP v1 flow.')
   const input=f.source==='model'?cmpReference():cmpLoaded(f.cdp)
   const fingerprint=await cmpIdentity(input)
   if(!current(ticket))return
   if(fingerprint!==f.fingerprint||input.cdp!==f.cdp)throw Error('Gather fingerprint mismatch. Reopen the matching survey.')
   if(f.startMs!==input.start||f.dtMs!==input.dt||f.n!==input.n||
      JSON.stringify(f.traces)!==JSON.stringify(input.traces.map(t=>[t.id,t.offset])))
    throw Error('Saved timing or trace identity differs from input.')
   const params=f.parameters
   const check=cmpScan(input,params)
   const col=(f.velocity-params.low)/params.step
   if(!Number.isFinite(f.velocity)||!Number.isInteger(col)||col<0||col>=check.count||
      !Number.isInteger(f.sample)||f.sample<0||f.sample>=input.n)throw Error('Invalid saved pick.')
   const recomputed=check.correct(f.velocity)
   if(JSON.stringify(recomputed.stack)!==JSON.stringify(f.stack)||JSON.stringify(recomputed.fold)!==JSON.stringify(f.fold))
    throw Error('Recomputed stack or fold differs from saved results.')
   el('Source').selectedIndex=+(f.source==='segy');el('Cdp').value=input.cdp
   fields.forEach(id=>el(id).value=params[id.toLowerCase()])
   read(input)
   shifts().forEach((node,i)=>node.value=params.shifts[i])
   el('Time').value=input.start+f.sample*input.dt;el('Vel').value=f.velocity
   p=params;result=check
   el('Vel').step=p.step;el('Vel').min=p.low;el('Vel').max=p.high
   el('Apply').disabled=el('Peak').disabled=false
   choose()
   if(!el('Save').disabled)status.textContent='Replay verified · Input fingerprint, stack and live fold match · '+(g.source==='model'?'Reference CMP':'CDP '+g.cdp)
  }catch(e){if(current(ticket))status.textContent='Replay stopped · '+e.message}
 }
 read()
}
