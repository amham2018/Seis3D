// Fault sticks belong to one grid instance. Vertices are in digitizing order,
// never sorted by trace, so vertical segments and reversals survive recovery.
'use strict'
const faultSets=new WeakMap()
const faultColors=['#ffbc26','#00e3d5','#ff6597','#a6ef59','#ba97ff']
function faultNative(z){
 return D.depthStep?(D.depthOrigin??0)+z*D.depthStep:D.dt?originTime+z*D.dt:z
}
function faultUnit(){return D.depthStep?'Depth (m)':D.dt?'Time (ms)':'Sample'}
function faultPoint(axis,line,u,z){
 const [x,y]=axis?[line,u]:[u,line],j=at(x,y)
 return {x,y,z,il:Y[y],xl:X[x],trace:sourceId(j),vertical:faultNative(z)}
}
// Return the portion of each segment on a displayed plane. Transverse cuts
// are single markers. No surface is inferred between separate sticks.
function faultCuts(points,key,value){
 const segments=[],marks=[]
 let prev
 for(const p of points){
  if(p[key]===value)marks.push(p)
  if(prev){
   const a=prev[key]-value,b=p[key]-value
   if(!a&&!b)segments.push([prev,p])
   if(a*b<0){
    const f=a/(a-b),q={}
    for(const k of ['x','y','z'])q[k]=prev[k]+f*(p[k]-prev[k])
    marks.push(q)
   }
  }
  prev=p
 }
 return {segments,marks}
}
function faultOverlay(ctx,state,project,plane=null,value=0,selected=-1){
 if(!state?.visible)return
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round'
 state.sticks.forEach((stick,i)=>{
  const pts=stick.points,color=faultColors[i%faultColors.length]
  const {segments,marks}=plane?faultCuts(pts,plane,value):
    {segments:pts.slice(1).map((p,j)=>[pts[j],p]),marks:pts}
  ctx.beginPath()
  for(const [a,b] of segments){ctx.moveTo(...project(a));ctx.lineTo(...project(b))}
  ctx.strokeStyle='#101722';ctx.lineWidth=4.5;ctx.stroke()
  ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.stroke()
  for(const p of marks){
   const [x,y]=project(p),hot=i===state.active&&p===pts[selected]
   ctx.beginPath();ctx.arc(x,y,hot?6:3.5,0,2*Math.PI)
   ctx.fillStyle=hot?'#fff':color;ctx.fill()
   ctx.strokeStyle='#101722';ctx.lineWidth=1.5;ctx.stroke()
   if(hot){ctx.strokeStyle=color;ctx.beginPath();ctx.arc(x,y,8,0,2*Math.PI);ctx.stroke()}
  }
 })
 ctx.restore()
}
function faultPlane(ctx,k,a,b,w,h,m,n,line){
 const state=faultSets.get(G)
 if(!volume||!state?.visible)return
 ctx.save();ctx.beginPath();ctx.rect(a,b,w,h);ctx.clip()
 faultOverlay(ctx,state,p=>[a+w*((k===1?p.y:p.x)+.5)/m,b+h*((k===2?p.y:p.z)+.5)/n],['y','x','z'][k],line)
 ctx.restore()
}
function faultPanel(){
 if(!volume||D.preview||D.variable||timingIssue||!regularLine(X)||!regularLine(Y)||D.count!==X.length*Y.length||
   D.n<2||Math.max(X.length,Y.length,D.n)>8192||Math.max(X.length,Y.length)*D.n>8000000)
  return panel('Fault sticks','<p>Open a complete rectangular grid with regular labels and uniform sampling. Each vertical section must have at most 8 million cells and 8192 bins or samples per axis.</p>')
 const grid=G,d=D
 if(!faultSets.has(grid))faultSets.set(grid,{sticks:[],active:-1,visible:true,history:[]})
 const state=faultSets.get(grid)
 const axis=tab===1&&sectionType===1?1:0
 let dir=axis,line=axis?B:A,selected=-1,section,limits,frame,pending,busy=false
 const current=()=>state.sticks[state.active]
 const lines=()=>dir?X:Y,columns=()=>dir?Y:X
 const unit=faultUnit(),fmt=v=>+v.toFixed(5)
 const maxPoints=5000,capacity=64
 const total=()=>state.sticks.reduce((n,s)=>n+s.points.length,0)
 panel('Fault sticks',`<div id=fsDesk>
 <div class=row><strong id=fsName></strong><span id=fsScope></span>
 <label class=push><input type=checkbox id=fsShow> Show overlays</label>
 <button id=fsRead>Open sticks…</button><input hidden type=file id=fsFile accept=".json">
 <button id=fsSave>Save sticks</button><button id=fsVerify class=primary hidden>Replace sticks</button></div>
 <div class=row id=fsTools><select aria-label="Section direction" id=fsDir><option>Inline</option><option>Crossline</option></select>
 <button id=fsBack aria-label="Previous line">−</button><input type=number step=any id=fsLine aria-label="Section label">
 <button id=fsNext aria-label="Next line">+</button><button id=fsGo>Go</button>
 <label>Gain × <input id=fsGain type=number value=1 min=.1 max=10 step=.1></label>
 <button id=fsNew class=primary>New stick</button><button id=fsUndo>Undo</button>
 <button id=fsReview class=push>Survey review</button><button id=fsTrace>Open trace</button></div>
 <div id=fsSplit>
 <div id=fsFrame><canvas id=fsCanvas aria-label="Original amplitude section. Click to append vertices or use numeric entry."></canvas></div>
 <section id=fsSide><div class=row><i id=fsChip></i><select id=fsList aria-label="Active fault stick"></select></div>
 <div class=row><input id=fsTitle maxlength=48 aria-label="Stick name"><button id=fsRename>Rename</button></div>
 <div id=fsTable><table><thead><tr><th>#</th><th>IL</th><th>XL</th><th>Sample</th><th id=fsUnit></th></tr></thead><tbody id=fsRows></tbody></table></div>
 <div id=fsEntry><label><span id=fsAxis></span><input type=number step=any id=fsU></label>
 <label>Sample (0-based)<input type=number step=1 min=0 id=fsZ></label></div>
 <div class=row><button id=fsAdd class=primary>Append</button><button id=fsUpdate>Move</button><button id=fsDelete>Remove point</button></div>
 <div id=fsDetail></div></section></div>
 <div id=fsStatus role=status></div>
 <small>Click in order to append. Select a row to edit or locate it. Save before switching surveys, remapping or reloading. Backups include survey identifiers and picks.</small>
 </div>`)
 const el=id=>$('fs'+id),canvas=el('Canvas'),desk=el('Desk'),status=el('Status')
 const live=()=>lab.open&&desk.isConnected&&D===d&&G===grid
 el('Name').textContent=d.name
 el('Unit').textContent=unit
 el('Show').checked=state.visible
 el('Z').max=d.n-1
 function origin(){
  section=null
  el('U').value=columns()[dir?A:B];el('Z').value=Z
 }
 function renderSection(){
  const n=d.n,m=columns().length,values=new Float32Array(n*m)
  for(let i=0;i<m;i++){
   const j=dir?at(line,i):at(i,line)
   values.set(d.values.subarray(j*n,(j+1)*n),i*n)
  }
  limits=percentClip(values,99)/Math.min(10,Math.max(.1,el('Gain').valueAsNumber||1))
  section=document.createElement('canvas');section.width=m;section.height=n
  const ctx=section.getContext('2d'),img=ctx.createImageData(m,n)
  for(let k=0;k<n;k++)for(let i=0;i<m;i++){
   const value=values[i*n+k],p=4*(k*m+i)
   if(!Number.isFinite(value))continue
   const f=Math.min(1,Math.abs(value)/limits)
   img.data[p]=246-f*(value<0?224:99)
   img.data[p+1]=246-f*(value<0?188:222)
   img.data[p+2]=245-f*(value<0?129:215)
   img.data[p+3]=255
  }
  ctx.putImageData(img,0,0)
 }
 function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!live()||!w||!h)return
  if(!section)renderSection()
  const ctx=canvas.getContext('2d'),dpi=window.devicePixelRatio||1
  canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi)
  ctx.scale(canvas.width/w,canvas.height/h)
  const a=68,b=50,s=w-a-26,t=h-b-31,m=columns().length,n=d.n
  frame={a,b,s,t,m,n}
  ctx.fillStyle='#8795a1';ctx.fillRect(a,b,s,t)
  ctx.drawImage(section,a,b,s,t)
  ctx.fillStyle=getComputedStyle(desk).color
  ctx.font='600 12px system-ui'
  ctx.fillText((dir?'Crossline ':'Inline ')+lines()[line]+'    /    '+(dir?'Inline':'Crossline')+' bins',a,18)
  ctx.textAlign='right';ctx.fillText(unit,a-8,18,58)
  ctx.font='12px monospace'
  for(const vertical of [false,true]){
   const len=vertical?n:m,count=Math.max(1,Math.min(len-1,Math.floor((vertical?t/54:s/98))))
   for(let i=0;i<=count;i++){
    const idx=Math.round(i*(len-1)/count),r=(idx+.5)/len
    ctx.textAlign=vertical?'right':'center'
    if(vertical)ctx.fillText(fmt(faultNative(idx)),a-8,b+t*r+4,58)
    else ctx.fillText(columns()[idx],a+s*r,b-10,52)
   }
  }
  ctx.textAlign='left'
  ctx.fillText('Blue −   /   Red +     Clip ±'+limits.toPrecision(4)+'     Original amplitude',a,h-10,s)
  ctx.beginPath();ctx.rect(a,b,s,t);ctx.clip()
  faultOverlay(ctx,state,p=>[a+s*((dir?p.y:p.x)+.5)/m,b+t*(p.z+.5)/n],dir?'x':'y',line,selected)
 }
 function refresh(message=''){
  const item=current(),points=item?.points||[],p=points[selected]
  el('Dir').selectedIndex=dir;el('Line').value=lines()[line]
  el('Back').disabled=line===0;el('Next').disabled=line===lines().length-1
  el('Axis').textContent=dir?'Inline':'Crossline'
  el('Undo').disabled=!state.history.length
  el('Review').disabled=el('Trace').disabled=el('Delete').disabled=el('Update').disabled=!p
  el('Rename').disabled=el('Title').disabled=!item
  el('Title').value=item?.name||''
  el('Show').checked=state.visible
  el('Chip').style.background=item?faultColors[state.active%faultColors.length]:'transparent'
  const list=el('List')
  list.replaceChildren(new Option('Start a new stick',''))
  state.sticks.forEach((stick,i)=>list.add(new Option(stick.name+' · '+(stick.dir?'XL ':'IL ')+(stick.dir?X:Y)[stick.line],i)))
  list.selectedIndex=state.active+1
  state.selected=selected
  const count=state.sticks.length,n=total()
  el('Scope').textContent=count+(count===1?' stick · ':' sticks · ')+n+(n===1?' vertex':' vertices')
  el('Save').disabled=!total()
  el('Rows').replaceChildren()
  points.forEach((q,i)=>{
   const row=el('Rows').insertRow(),button=document.createElement('button')
   button.textContent=i+1;button.setAttribute('aria-label','Select vertex '+(i+1))
   row.insertCell().append(button)
   for(const v of [q.il,q.xl,q.z,fmt(q.vertical)])row.insertCell().textContent=v
   row.onclick=()=>{if(!busy){selected=i;refresh();el('Rows').rows[i].querySelector('button').focus()}}
   row.classList.toggle('chosen',i===selected)
  })
  if(p){
   el('U').value=dir?p.il:p.xl;el('Z').value=p.z
   el('Rows').rows[selected].scrollIntoView({block:'nearest'})
  }
  el('Detail').textContent=p?'Trace '+p.trace+' · Amplitude '+numberText(d.values[at(p.x,p.y)*d.n+p.z]):'No point selected'
  status.textContent=message||(item?'Editing '+item.name+' · '+points.length+' vertices':'Click a sample or choose Append to begin a stick on this section.')
  draw()
 }
 function snapshot(){
  state.history.push({sticks:structuredClone(state.sticks),active:state.active,selected,dir,line})
  if(state.history.length>10)state.history.shift()
  pending=null;el('Verify').hidden=true
 }
 function navigate(axis,index){
  if(index<0||index>=(axis?X:Y).length)return
  state.active=-1;selected=-1;dir=axis;line=index;origin();refresh()
 }
 function update(move,u=columns().indexOf(el('U').valueAsNumber),z=el('Z').valueAsNumber){
  if(busy)return
  if(!Number.isInteger(z)||z<0||z>=d.n||u<0||u>=columns().length){
   status.textContent='Enter an existing bin and an integer sample from 0 to '+(d.n-1)+'.';return
  }
  if(!move&&(total()>=maxPoints||!current()&&state.sticks.length>=capacity)){
   status.textContent='Limit of 64 sticks or 5000 vertices reached.';return
  }
  const point=faultPoint(dir,line,u,z)
  if(!Number.isFinite(d.values[at(point.x,point.y)*d.n+z])){status.textContent='No finite sample here.';return}
  if(current()?.points.some((p,i)=>(!move||i!==selected)&&p.x===point.x&&p.y===point.y&&p.z===z)){
   status.textContent='This vertex already exists on the active stick.';return
  }
  snapshot()
  if(!current()){
   state.active=state.sticks.length
   state.sticks.push({name:'Stick '+(state.active+1),dir,line,points:[]})
  }
  const pts=current().points
  if(!move)selected=pts.length
  pts[selected]=point;state.visible=true
  refresh()
 }
 canvas.onclick=e=>{
  if(!frame)return
  const {a,b,s,t,m,n}=frame,r=canvas.getBoundingClientRect()
  const u=Math.floor(((e.clientX-r.left)*canvas.clientWidth/r.width-a)*m/s)
  const z=Math.floor(((e.clientY-r.top)*canvas.clientHeight/r.height-b)*n/t)
  if(u>=0&&u<m&&z>=0&&z<n)update(false,u,z)
 }
 el('Gain').onchange=()=>{
  if(!el('Gain').checkValidity()||!el('Gain').value)el('Gain').value=1
  section=null;draw()
 }
 el('Add').onclick=()=>update(false)
 el('Update').onclick=()=>update(true)
 el('Show').onchange=()=>{state.visible=el('Show').checked;draw()}
 el('New').onclick=()=>navigate(dir,line)
 el('Go').onclick=()=>{
  const i=lines().indexOf(el('Line').valueAsNumber)
  if(i<0){status.textContent='Choose an existing line label.';return}
  navigate(dir,i)
 }
 el('Line').onkeydown=e=>{if(e.key==='Enter')el('Go').click()}
 el('Next').onclick=()=>navigate(dir,line+1)
 el('Back').onclick=()=>navigate(dir,line-1)
 el('Dir').onchange=()=>navigate(el('Dir').selectedIndex,el('Dir').selectedIndex?B:A)
 el('List').onchange=()=>{
  state.active=el('List').selectedIndex-1
  const stick=current()
  if(!stick)return navigate(dir,line)
  dir=stick.dir;line=stick.line;selected=stick.points.length-1;section=null;refresh()
 }
 el('Rename').onclick=()=>{
  const name=el('Title').value.trim()
  if(!name)return
  snapshot();current().name=name;refresh()
 }
 el('Delete').onclick=()=>{
  snapshot()
  const pts=current().points
  pts.splice(selected,1);selected=Math.min(selected,pts.length-1)
  if(!pts.length){state.sticks.splice(state.active,1);state.active=-1}
  refresh()
 }
 el('Undo').onclick=()=>{
  const last=state.history.pop()
  if(!last)return
  state.sticks=last.sticks;state.active=last.active
  ;({dir,line,selected}=last)
  pending=null;el('Verify').hidden=true;section=null;refresh()
 }
 function locate(reviewMode){
  const p=current().points[selected]
  A=p.y;B=p.x;Z=p.z;trace=at(B,A)
  closeLab()
  if(reviewMode)setSceneMode(4)
  else switchTab(5)
 }
 el('Review').onclick=()=>locate(true)
 el('Trace').onclick=()=>locate(false)
 const schema='seis3d.faults.v1'
 function validate(sticks){
  const fail=()=>{throw Error('Invalid stick, trace identity or native coordinate.')}
  if(!Array.isArray(sticks)||!sticks.length||sticks.length>capacity)fail()
  let count=0
  return sticks.map(({dir,line,name,points})=>{
   if(![0,1].includes(dir)||!Number.isInteger(line)||line<0||line>=(dir?X:Y).length||
      typeof name!=='string'||!name.trim()||name.length>48||!Array.isArray(points)||!points.length)fail()
   count+=points.length
   if(count>maxPoints)fail()
   const seen=new Set()
   return {name,dir,line,points:points.map(point=>{
    const {x,y,z}=point
    if(![x,y,z].every(Number.isInteger)||x<0||y<0||z<0||x>=X.length||y>=Y.length||z>=d.n||
       (dir?x:y)!==line||!Number.isFinite(d.values[at(x,y)*d.n+z]))fail()
    const q=faultPoint(dir,line,dir?y:x,z),key=q.trace+'/'+z
    if(seen.has(key)||Object.keys(q).some(k=>point[k]!==q[k]))fail()
    seen.add(key)
    return q
   })}
  })
 }
 async function transfer(file){
  const controls=desk.querySelectorAll('button,input,select')
  busy=true;pending=null;el('Verify').hidden=true
  controls.forEach(node=>node.disabled=true)
  status.textContent='Checking survey, trace order and original samples…'
  let message
  try{
   if(file&&file.size>2*1024*1024)throw Error('Use a fault backup up to 2 MiB.')
   const data=file?JSON.parse(await file.text()):{schema,unit,sticks:state.sticks}
   if(!live())return
   if(data.schema!==schema||data.unit!==unit)throw Error('Fault schema or sample units differ.')
   const sticks=validate(data.sticks)
   const payload={schema,unit,sticks}
   const fingerprint=await viewFingerprint(payload)
   if(!live())return
   if(file){
    if(fingerprint!==data.fingerprint)throw Error('Survey or backup mismatch. Existing sticks are unchanged.')
    pending=sticks;el('Verify').hidden=false
    message='Verified '+sticks.length+' sticks · '+sticks.reduce((n,s)=>n+s.points.length,0)+' vertices. Replace current sticks or close to cancel.'
   }else{
    download(new Blob([JSON.stringify({...payload,fingerprint})],{type:'application/json'}),'Seis3D-faults.json')
    message='Backup requested. Check the download before leaving this survey.'
   }
  }catch(e){message=e.message}
  finally{
   busy=false
   if(live()){controls.forEach(node=>node.disabled=false);refresh(message)}
  }
 }
 el('Save').onclick=()=>transfer()
 el('Read').onclick=()=>el('File').click()
 el('File').onchange=()=>{
  const file=el('File').files[0]
  el('File').value=''
  if(file)transfer(file)
 }
 el('Verify').onclick=()=>{
  if(!pending||!live())return
  const sticks=pending
  snapshot();state.sticks=sticks;state.active=0;state.visible=true
  dir=current().dir;line=current().line;selected=0;section=null;refresh('Sticks restored · Undo to return to the previous set.')
 }
 const observer=new ResizeObserver(()=>{if(!live())observer.disconnect();else draw()})
 observer.observe(canvas)
 const palette=new MutationObserver(draw)
 palette.observe(document.body,{attributes:true,attributeFilter:['style']})
 lab.addEventListener('close',()=>{observer.disconnect();palette.disconnect();if(G===grid)paint()},{once:true})
 if(current()){dir=current().dir;line=current().line;selected=state.selected}
 origin();refresh()
}
