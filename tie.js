// Vertical well, normal incidence. The first top carries the TWT datum.
// Evaluate the wavelet at fractional arrivals rather than rounding depth picks.
'use strict'
function tieLayers(text,datum){
 const lines=text.trim().split(/\r?\n/)
 if(lines[0].trim()!=='TVD_m,Vp_m_s,Rho_g_cc')throw Error('Expected TVD_m,Vp_m_s,Rho_g_cc on line 1.')
 if(lines.length<3||lines.length>2001)throw Error('Provide 2 to 2000 layer tops.')
 const layers=[]
 for(const [i,line] of lines.slice(1).entries()){
  const fields=line.split(',').map(s=>s.trim())
  const [depth,vp,rho]=fields.map(Number)
  if(fields.length!==3||fields.some(s=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s))||
    !Number.isFinite(depth)||Math.abs(depth)>100000||!(vp>=100&&vp<=12000)||!(rho>=.1&&rho<=10))
   throw Error('Check depth, velocity (100–12000 m/s) and density (0.1–10 g/cc) on line '+(i+2)+'.')
  const last=layers.at(-1),impedance=vp*rho/1000
  if(last&&depth<=last.depth)throw Error('Depth must increase on line '+(i+2)+'.')
  const twt=last?last.twt+2000*(depth-last.depth)/last.vp:datum
  const rc=last?(impedance-last.impedance)/(impedance+last.impedance):0
  layers.push({depth,vp,rho,impedance,twt,rc})
 }
 return layers
}
function tieModel(samples,dt,start,options){
 const {csv,datum,first,last,hz,radius}=options
 if(![datum,first,last,hz,radius,dt,start].every(Number.isFinite)||dt<=0)throw Error('Enter finite times, wavelet and scan parameters.')
 if(hz<1||hz>=500/dt||hz>250)throw Error('Use 1–250 Hz below the Nyquist frequency of '+(500/dt).toFixed(2)+' Hz.')
 const a=Math.ceil((first-start)/dt-1e-8),b=Math.floor((last-start)/dt+1e-8)
 const m=b-a+1,r=Math.floor(radius/dt+1e-8)
 if(a<0||b>=samples.length||m<16||m>8192)throw Error('Use 16–8192 samples inside this trace.')
 if(r<1||r>256)throw Error('Use a search radius of 1–256 sample intervals.')
 const layers=tieLayers(csv,datum)
 const recorded=Float64Array.from(samples.subarray(a,b+1))
 if(!recorded.every(Number.isFinite))throw Error('Missing amplitude in gate. Choose a continuous interval.')
 const base=start+(a-r)*dt,model=new Float64Array(m+2*r)
 // Truncate at six Gaussian scale lengths, envelope below 3e-16.
 const factor=Math.PI*hz/1000,half=6/factor
 for(const {rc,twt} of layers){
  if(!rc)continue
  const lo=Math.max(0,Math.floor((twt-half-base)/dt)),hi=Math.min(model.length-1,Math.ceil((twt+half-base)/dt))
  for(let i=lo;i<=hi;i++){
   const u=((base+i*dt-twt)*factor)**2
   model[i]+=rc*(1-2*u)*Math.exp(-u)
  }
 }
 // Fixed observed gate at every lag. A positive lag delays the synthetic.
 const mean=recorded.reduce((s,v)=>s+v,0)/m
 const demeaned=recorded.map(v=>v-mean)
 const power=demeaned.reduce((s,v)=>s+v*v,0)
 if(!power||recorded.every(v=>v===recorded[0]))throw Error('The observed gate has no amplitude variation.')
 const lags=[]
 let peak=null
 for(let k=-r;k<=r;k++){
  const offset=r-k
  let sum=0,xy=0,xx=0
  for(let i=0;i<m;i++)sum+=model[offset+i]
  for(let i=0;i<m;i++){
   const v=model[offset+i]-sum/m
   xx+=v*v;xy+=v*demeaned[i]
  }
  const score=xx>1e-24?Math.min(1,Math.max(-1,xy/Math.sqrt(power*xx))):null
  lags.push({k,ms:k*dt,score})
  if(score!==null&&(!peak||Math.abs(score)>Math.abs(peak.score)||
     Math.abs(score)===Math.abs(peak.score)&&Math.abs(k)<Math.abs(peak.k)))peak=lags.at(-1)
 }
 if(!peak)throw Error('No synthetic energy. Check the datum, layer contrasts and gate.')
 return {a,b,m,r,dt,start,layers,model,recorded,lags,peak}
}
const tieSessions=new WeakMap()
function tiePanel(){
 if(D.preview||D.depthStep||D.variable||timingIssue||!(D.dt>0)||D.n<16)
  return panel('Synthetic well tie','<p>Open a uniformly time-sampled survey with at least 16 samples per trace. Confirm the interval and delay before tying a vertical well.</p>')
 const d=D,dt=d.dt,start=originTime,end=start+(d.n-1)*dt
 const fmt=v=>+v.toFixed(6),signed=v=>(v>0?'+':'')+fmt(v)
 const target=d.delta&&volume?at(X.indexOf(2140),Y.indexOf(1132)):-1
 const previous=tieSessions.get(d)
 let j=volume&&tab!==5?at(B,A):trace,result=null,config,selected=0,lag=0,reverse=false
 if(j<0||j>=d.count)return panel('Synthetic well tie','<p>Select a populated trace first.</p>')
 const numField=(id,title)=>'<label>'+title+'<input id=wt'+id+' type=number step=any></label>'
 panel('Synthetic well tie',`<div id=wtDesk>
 <div class=row><button id=wtPrev aria-label="Previous trace">−</button><strong id=wtTrace></strong>
 <button id=wtNext aria-label="Next trace">+</button><span id=wtTiming></span>
 <button id=wtExample class=push ${target<0?'hidden':''}>Delta sand example</button>
 <button id=wtLocate>Survey review</button><button id=wtPlot>Open trace</button>
 <button id=wtSave>Export tie JSON</button></div>
 <div id=wtSplit><div id=wtSide>
 <div class=row><strong>Layer tops</strong><button id=wtOpen class=push>Load CSV…</button><input id=wtFile hidden type=file accept=".csv,text/csv"></div>
 <textarea id=wtData wrap=off spellcheck=false maxlength=200000 aria-label="Layer tops CSV"></textarea>
 <small>Vertical depth in m · interval Vp in m/s · density in g/cc. Each row starts a layer.</small>
 <div id=wtParams>
 ${numField('Datum','First top TWT (ms)')}${numField('Hz','Ricker peak (Hz)')}
 ${numField('First','Gate start (ms)')}${numField('Last','Gate end (ms)')}
 ${numField('Radius','Scan ± (ms)')}</div>
 <button class=primary id=wtRun>Model and correlate</button>
 <div class=row><strong>Alignment</strong><button id=wtBest class=push>Use peak |r|</button></div>
 <div class=row id=wtAdjust><select id=wtLag aria-label="Synthetic shift in milliseconds"></select>
 <label><input type=checkbox id=wtReverse> Reverse synthetic</label></div>
 <small>Positive shifts delay the synthetic. Compare with the original trace at a fixed gate.</small>
 </div>
 <div id=wtMain><div id=wtStats></div>
 <div id=wtFrame><canvas id=wtCanvas aria-label="Layer, reflection, synthetic, seismic and correlation tracks"></canvas></div>
 <div class=row id=wtReadout><label>Pick TWT (ms) <input id=wtPick type=number step=any></label><output id=wtDetail></output></div>
 </div></div>
 <div id=wtStatus role=status></div></div>`)
 const el=id=>$('wt'+id),desk=el('Desk'),canvas=el('Canvas'),status=el('Status')
 const live=()=>lab.open&&desk.isConnected&&D===d
 const get=id=>el(id).valueAsNumber
 const params={Datum:'datum',Hz:'hz',First:'first',Last:'last',Radius:'radius'}
 const actions=['Best','Lag','Reverse','Locate','Plot','Save','Pick']
 function neighbor(step){
  if(!volume)return j+step
  const x=X.indexOf(val(j,21))+step,y=Y.indexOf(val(j,20))
  return x<0||x>=X.length||y<0?-1:at(x,y)
 }
 function stepTrace(step){
  const target=neighbor(step)
  if(!live()||target<0||target>=d.count)return
  const replay=result?{selected,lag,reverse}:null
  j=target;identify()
  if(replay)run(replay)
 }
 el('Prev').onclick=()=>stepTrace(-1)
 el('Next').onclick=()=>stepTrace(1)
 function identify(){
  el('Prev').disabled=neighbor(-1)<0
  el('Next').disabled=neighbor(1)<0||neighbor(1)>=d.count
  el('Prev').title=volume?'Previous crossline':'Previous trace in file order'
  el('Next').title=volume?'Next crossline':'Next trace in file order'
  el('Trace').textContent='Source trace '+sourceId(j)+(volume?'   ·   IL '+val(j,20)+'   XL '+val(j,21):'')
  el('Timing').textContent=fmt(start)+' – '+fmt(end)+' ms   /   Δt '+fmt(dt)+' ms'
  el('Locate').hidden=!volume
 }
 function invalidate(message){
  result=null;canvas.onclick=null
  for(const id of actions)el(id).disabled=true
  el('Stats').textContent='Original trace   /   Zero-phase Ricker   /   Normal incidence'
  el('Detail').textContent='';el('Pick').value='';el('Lag').replaceChildren();el('Reverse').checked=false
  status.textContent=message
  draw()
 }
 function run(replay){
  try{
   config={csv:el('Data').value}
   for(const [id,key] of Object.entries(params))config[key]=get(id)
   result=tieModel(d.values.subarray(j*d.n,(j+1)*d.n),dt,start,config)
   const {lags,a,b}=result
   el('Lag').replaceChildren(...lags.map(p=>new Option(signed(p.ms)+' ms',p.k)))
   selected=replay?.selected??Math.round((a+b)/2)
   lag=replay?.lag??0;reverse=replay?.reverse??false
   for(const id of actions)el(id).disabled=false
   refresh()
  }catch(e){invalidate(e.message)}
 }
 function refresh(){
  const {a,b,lags,peak,r,m,recorded,model}=result
  const sign=reverse?-1:1,score=lags[r+lag].score
  const corr=v=>v===null?'—':(sign*v).toFixed(4)
  el('Stats').textContent='Gate '+fmt(start+a*dt)+' – '+fmt(start+b*dt)+' ms   ·   '+m+' samples     |     r (0) '+corr(lags[r].score)+'     |     Peak |r| at '+signed(peak.ms)+' ms   ·   r '+corr(peak.score)+'     |     Applied r '+corr(score)
  el('Lag').value=lag;el('Reverse').checked=reverse
  el('Pick').value=fmt(start+selected*dt);el('Pick').step=dt;el('Pick').min=fmt(start+a*dt);el('Pick').max=fmt(start+b*dt)
  const t=start+(selected-lag)*dt
  const layer=result.layers.findLast(q=>q.twt<=t)
  const depth=layer?fmt(layer.depth+(t-layer.twt)*layer.vp/2000):null
  el('Detail').textContent='Sample '+selected+'   ·   TVD '+(depth===null?'—':depth.toFixed(2)+' m')+'   ·   Syn '+(sign*model[selected-a+r-lag]).toPrecision(5)+'   ·   Trace '+recorded[selected-a].toPrecision(5)
  status.textContent=(result.layers[0].twt+lag*dt>start+a*dt?'Gate begins above the model. ':'')+(Math.abs(peak.k)===r?'Peak at scan limit. Widen the scan. ':peak.score<0&&!reverse?'Negative peak. Check polarity. ':'')+'Click a track to locate a sample or the lag curve to shift. Check the trace location and time datum independently.'
  tieSessions.set(d,{j,config,lag,reverse,selected,start,dt})
  draw()
 }
 function fill(options){
  for(const [id,key] of Object.entries(params))el(id).value=options[key]
  el('Data').value=options.csv;identify()
 }
 function example(){
  j=target
  // Pelican Delta sand centre, IL 1132 / XL 2140. Simplified contrasts
  // around the package top and the two sand boundaries only.
  fill({csv:'TVD_m,Vp_m_s,Rho_g_cc\n990,2200,2.30\n1173,3200,1.87\n1333,2400,1.90\n1376.2,3200,1.81',
    datum:938.181818,hz:26,first:1000,last:1340,radius:40})
  run()
 }
 el('Example').onclick=example
 el('Run').onclick=()=>run()
 el('Best').onclick=()=>{lag=result.peak.k;refresh()}
 el('Lag').onchange=()=>{lag=Number(el('Lag').value);refresh()}
 el('Reverse').onchange=()=>{reverse=el('Reverse').checked;refresh()}
 el('Pick').onchange=()=>{
  const v=get('Pick')
  if(Number.isFinite(v))selected=Math.min(result.b,Math.max(result.a,Math.round((v-start)/dt)))
  refresh()
 }
 for(const id of [...Object.keys(params),'Data'])el(id).oninput=()=>invalidate('Inputs changed. Run Model and correlate to update the tie.')
 el('Open').onclick=()=>el('File').click()
 el('File').onchange=async()=>{
  const file=el('File').files[0]
  el('File').value=''
  if(!file)return
  try{
   if(file.size>200000)throw Error('Use a CSV up to 200000 bytes.')
   const text=await file.text()
   if(!live())return
   el('Data').value=text
   invalidate('CSV loaded. Verify units and the first top time, then run Model and correlate.')
  }catch(e){invalidate(e.message)}
 }
 function locate(review){
  if(!live()||!result)return
  linkTrace(j);Z=selected;closeLab()
  if(review)setSceneMode(4)
  else switchTab(5)
 }
 el('Locate').onclick=()=>locate(true)
 el('Plot').onclick=()=>locate(false)
 el('Save').onclick=()=>{
  if(!live()||!result)return
  const {a,b,layers,model,r,lags,peak}=result
  const data={schema:'seis3d.tie.v1',sourceTrace:sourceId(j),...(volume?{inline:val(j,20),crossline:val(j,21)}:{}),
   units:{depth:'m',vp:'m/s',rho:'g/cc',impedance:'MRayl',time:'ms',hz:'Hz'},
   method:'Normal incidence, zero-phase Ricker, fixed observed gate, signed Pearson r before polarity reversal',
   dt,start,firstSample:a,lastSample:b,selected,settings:config,layers,lags,peak,shiftMs:lag*dt,reverse,
   appliedR:lags[lag+r].score===null?null:lags[lag+r].score*(reverse?-1:1),
   synthetic:Array.from(model.subarray(r-lag,r-lag+b-a+1),v=>reverse?-v:v)}
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),'Seis3D-tie.json')
 }
 function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!live()||!w||!h)return
  const ratio=window.devicePixelRatio||1,c=canvas.getContext('2d')
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);c.scale(canvas.width/w,canvas.height/h)
  const [,bg,panel,,ink,mut,blue,light]=theme
  const orange=light?'#ad4300':'#ffb161',teal=light?'#007364':'#50d9c2',red=light?'#b52642':'#ff8298'
  function text(str,x,y,color=mut,align='center',bold=false,width=w){
   c.font=bold?'600 12px system-ui':'12px monospace'
   c.fillStyle=color;c.textAlign=align;c.fillText(str,x,y,width)
  }
  function line(x,y,u,v,color=gridInk,width=1){
   c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=width;c.strokeStyle=color;c.stroke()
  }
  c.fillStyle=bg;c.fillRect(0,0,w,h)
  if(!result){
   text('Load a layer table or paste values under the CSV header.',w/2,h/2-16,ink,'center',true)
   text('Use the first top time to anchor depth to the trace.',w/2,h/2+10)
   return
  }
  const {a,m,r,model,recorded,layers,lags}=result
  const left=70,right=w-20,top=44,bottom=h-148,span=bottom-top
  const width=(right-left)/5,mid=i=>left+(i+.5)*width
  const y=i=>top+i*span/(m-1),index=t=>(t-start)/dt-a+lag
  const sign=reverse?-1:1
  const syn=model.slice(r-lag,r-lag+m).map(v=>sign*v)
  const max=arr=>arr.reduce((p,v)=>Math.max(p,Math.abs(v)),0)||1
  const sm=max(syn),rm=max(recorded),imp=max(layers.map(p=>p.impedance)),ref=max(layers.map(p=>p.rc))
  c.fillStyle=panel;c.fillRect(0,0,w,top-3)
  text('TWT',left-10,16,ink,'right',true);text('ms',left-10,33,mut,'right')
  const labels=['Impedance','Reflectivity','Synthetic','Original','Overlay']
  const scales=['0–'+imp.toFixed(2)+' MRayl','±'+ref.toFixed(3),'±'+sm.toPrecision(3),'±'+rm.toPrecision(3),'Peak scaled']
  labels.forEach((s,i)=>{
   text(s,mid(i),16,[teal,ink,orange,blue,ink][i],'center',true,width-5)
   text(scales[i],mid(i),33,mut,'center',false,width-6)
   line(left+i*width,top,left+i*width,bottom)
   if(i)line(mid(i),top,mid(i),bottom)
  })
  line(right,top,right,bottom)
  const cursor=y(selected-a),ticks=Math.max(2,Math.floor(span/46))
  for(let k=0;k<=ticks;k++){
   const i=Math.round(k*(m-1)/ticks)
   line(left,y(i),right,y(i))
   if(Math.abs(y(i)-cursor)>17)text(fmt(start+(a+i)*dt),left-9,y(i)+4,ink,'right',false,left-10)
  }
  c.save();c.beginPath();c.rect(left,top,right-left,span);c.clip()
  for(const [k,p] of layers.entries()){
   const y0=y(index(p.twt)),y1=k+1<layers.length?y(index(layers[k+1].twt)):bottom
   const x=left+width*.91*p.impedance/imp
   if(y1<top||y0>bottom)continue
   c.fillStyle=teal;c.globalAlpha=.16;c.fillRect(left,y0,x-left,y1-y0);c.globalAlpha=1
   line(x,y0,x,y1,teal,2)
   if(k){
    line(left+width*.91*layers[k-1].impedance/imp,y0,x,y0,teal,2)
    const u=mid(1)+p.rc*width*.43/ref
    line(mid(1),y0,u,y0,p.rc>0?red:blue,2.5)
   }
  }
  function wave(i,values,scale,color,fill){
   const x=k=>mid(i)+width*.44*values[k]/scale
   if(fill){
    c.beginPath();c.moveTo(mid(i),top)
    for(let k=0;k<m;k++)c.lineTo(Math.max(mid(i),x(k)),y(k))
    c.lineTo(mid(i),bottom);c.closePath();c.globalAlpha=.45;c.fillStyle=color;c.fill();c.globalAlpha=1
   }
   c.beginPath()
   for(let k=0;k<m;k++)c.lineTo(x(k),y(k))
   c.strokeStyle=color;c.lineWidth=1.6;c.stroke()
  }
  wave(2,syn,sm,orange,true);wave(3,recorded,rm,blue,true)
  wave(4,recorded,rm,blue,false);wave(4,syn,sm,orange,false)
  c.restore()
  c.setLineDash([5,3]);line(left,cursor,right,cursor,orange,1.5);c.setLineDash([])
  c.fillStyle=orange;c.fillRect(2,cursor-9,left-6,18)
  text(fmt(start+selected*dt),left-9,cursor+4,bg,'right',true,left-12)
  const zero=h-65,s=36,Xpos=k=>left+(k+r)*(right-left)/(2*r)
  text('Correlation   /   shift (ms)',left,bottom+23,ink,'left',true)
  text('Applied  '+signed(lag*dt)+' ms',right,bottom+23,orange,'right',true)
  for(const q of [-1,0,1]){
   line(left,zero-q*s,right,zero-q*s);text(q,left-10,zero-q*s+4,mut,'right')
  }
  for(let k=-r;k<=r;k+=r){
   line(Xpos(k),zero-s,Xpos(k),zero+s)
   text(signed(k*dt),Xpos(k),h-9,ink,k===r?'right':'center')
  }
  c.beginPath()
  let active=false
  for(const {k,score} of lags){
   if(score===null){active=false;continue}
   c[active?'lineTo':'moveTo'](Xpos(k),zero-sign*score*s);active=true
  }
  c.strokeStyle=teal;c.lineWidth=2;c.stroke()
  line(Xpos(lag),zero-s,Xpos(lag),zero+s,orange,1.5)
  if(lags[lag+r].score!==null){
   c.beginPath();c.arc(Xpos(lag),zero-sign*lags[lag+r].score*s,4,0,Math.PI*2)
   c.fillStyle=orange;c.fill()
  }
  canvas.onclick=e=>{
   if(!result||e.offsetX<left||e.offsetX>right)return
   if(e.offsetY>=top&&e.offsetY<=bottom)selected=a+Math.round((m-1)*(e.offsetY-top)/span)
   else if(Math.abs(e.offsetY-zero)<=s)lag=Math.round(2*r*(e.offsetX-left)/(right-left))-r
   else return
   refresh()
  }
 }
 const observer=new ResizeObserver(draw),palette=new MutationObserver(draw)
 observer.observe(canvas);palette.observe(document.body,{attributes:true,attributeFilter:['style']})
 lab.addEventListener('close',()=>{observer.disconnect();palette.disconnect()},{once:true})
 if(previous?.j===j&&previous.dt===dt&&previous.start===start){fill(previous.config);run(previous)}
 else if(j===target)example()
 else{
  fill({csv:'TVD_m,Vp_m_s,Rho_g_cc\n',datum:start,first:start,last:fmt(start+Math.min(8191,d.n-1)*dt),
   radius:fmt(dt*10),hz:Math.max(1,Math.min(25,Math.floor(250/dt)))})
  invalidate('Select a vertical well at this trace. Anchor the first top to two-way time. The export includes layer data.')
 }
}
