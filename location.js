'use strict'
const surveyLocations=new WeakMap()
function headerProjection(text){
 const codes=new Set(Array.from(text.matchAll(/\bEPSG[\s:=#()_-]*(?:(?:CODE|ID)[\s:=#_-]*)?(\d{4,6})\b/gi),m=>m[1]))
 const zones=Array.from(text.matchAll(/\bUTM[\s:_/-]*(?:ZONE[\s:=_-]*)?(\d{1,2})\s*(NORTH|SOUTH|N|S)?\b/gi))
 const wgs=/\bWGS[ _-]*(?:19)?84\b/i.test(text)
 for(const [,z,h] of zones)if(h&&+z>=1&&+z<=60&&(wgs||codes.size))codes.add(String((/^n/i.test(h)?32600:32700)+Number(z)))
 const code=[...codes][0]
 const conflict=codes.size>1||zones.some(([,z])=>code&&Number(code.slice(-2))!==+z)||/\b(?:NAD[ _-]*(?:27|83)|ED[ _-]*50|GDA[ _-]*(?:94|2020)|ETRS[ _-]*89)\b/i.test(text)
 const ok=!conflict&&codes.size===1&&/^(4326|32[67](0[1-9]|[1-5]\d|60))$/.test(code)
 return {code:ok?code:'',label:conflict?'Conflicting CRS hints':codes.size?'Header EPSG '+[...codes].join(', ')+(ok?'':' · unsupported'): 'No complete CRS in header'}
}
function drawEarth(canvas,point,zoom=1,positions=[]){
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height
 const scale=w/360*zoom,lon=zoom===1?0:point[0],lat=zoom===1?0:point[1]
 const X=x=>w/2+(x-lon)*scale,Y=y=>h/2-(y-lat)*scale
 ctx.fillStyle='#092238';ctx.fillRect(0,0,w,h)
 ctx.strokeStyle='#55788a';ctx.fillStyle='#285563';ctx.lineWidth=1
 for(const shift of zoom===1?[0]:[-360,0,360])for(const ring of earthOutlines){
  ctx.beginPath()
  for(const [x,y] of ring)ctx.lineTo(X(x+shift),Y(y))
  ctx.closePath();ctx.fill();ctx.stroke()
 }
 const step=zoom===1?30:zoom===6?10:2
 ctx.strokeStyle='#8ec9da35';ctx.fillStyle='#b0c7d7';ctx.font='18px monospace'
 for(let x=-360;x<=360;x+=step){
  const xx=X(x)
  if(xx<0||xx>w)continue
  ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,h);ctx.stroke()
  ctx.fillText(((x+540)%360-180)+'°',xx+5,h-10)
 }
 for(let y=-90;y<=90;y+=step){
  ctx.beginPath();ctx.moveTo(0,Y(y));ctx.lineTo(w,Y(y));ctx.stroke()
  ctx.fillText(y+'°',6,Y(y)-4)
 }
 if(point){
  ctx.fillStyle='#56e5c9'
  for(const [x,y] of positions)ctx.fillRect(X(x+360*Math.round((lon-x)/360))-1,Y(y)-1,2,2)
  const x=X(point[0]),y=Y(point[1])
  ctx.strokeStyle='#ffbe59';ctx.lineWidth=4
  ctx.beginPath();ctx.arc(x,y,17,0,2*Math.PI);ctx.stroke()
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,6,0,2*Math.PI);ctx.fill()
 }
}
function locationReport(){
 const entry=surveyLocations.get(D)
 if(!entry)return ''
 return '<h2>Survey location · loaded traces</h2><p>'+escapeText(entry.label)+'</p><img style="width:100%" alt="Earth overview and survey positions" src="'+entry.image+'"><p>Natural Earth · approximate geographic context</p>'
}
function surveyLocation(){
 const zgy=D.format==='ZGY'
 if(D.shape&&!zgy||D.demo)return panel('Earth map','<p>No physical XY coordinates available. Load SEG-Y, Seismic Unix or georeferenced ZGY.</p>')
 const hint=headerProjection(D.bin?D.text:'')
 const previous=surveyLocations.get(D)
 const source=!zgy&&(D.su||D.rev<1||!Array.from({length:Math.min(D.count,100)},(_,i)=>val(i,18)||val(i,19)).some(Boolean))
 panel('Earth map',`<p>${escapeText(D.name)} · ${escapeText(hint.label)} · loaded traces</p>
 <div class=row><label>Coordinates <select id=earthPair>${zgy?'<option value=18>ZGY world XY</option>':(D.su||D.rev<1?'':'<option value=18>CDP 181 / 185</option>')+'<option value=11>Source 73 / 77</option><option value=13>Receiver 81 / 85</option>'}</select></label>
 <label>EPSG <input id=earthCode placeholder="32631" value="${hint.code}" style="width:95px"></label>
 <button class=primary id=earthPlot>Map survey</button></div>
 <p id=earthHelp>${hint.code?'Check the detected CRS and coordinate pair.':'Which region is the survey in? Click its approximate location on the world map to suggest a WGS84 UTM zone, or enter the known EPSG code.'} Supports WGS84 UTM and geographic EPSG 4326.</p>
 <div id=earthStatus></div>
 <div style="display:flex;flex-wrap:wrap;gap:8px"><canvas aria-label="World map" id=earthView width=1200 height=600 style="width:100%;height:auto;cursor:crosshair"></canvas><canvas id=earthDetail width=600 height=600 style="width:32%;height:auto;display:none"></canvas></div>
 <div class=row><button id=earthGlobal>World</button><button id=earthRegion>Region</button><button id=earthLocal>Local</button><small>Natural Earth · geographic overview · north up</small></div>
 <p id=earthSummary></p><button id=earthSave disabled>Confirm location for client report</button>`)
 lab.style.width='min(1100px,90vw)'
 const view=$('earthView'),detail=$('earthDetail'),code=$('earthCode'),pair=$('earthPair')
 if(source)pair.value='11'
 let positions=[],centre=null,label='',zoom=1,manual=false
 function reset(){
  surveyLocations.delete(D);centre=null;zoom=1
  view.style.width='100%';detail.style.display='none'
  $('earthStatus').textContent='';$('earthSummary').textContent=''
  $('earthSave').disabled=true;drawEarth(view,null)
 }
 function plot(){
  reset()
  try{
   const id=code.value.trim(),geo=id==='4326',field=+pair.value
   const transform=geo?null:proj4(utmDefinition(id),'EPSG:4326')
   if(zgy){
    const meta=JSON.parse(D.text)
    if(geo||meta.horizontalDimension!==1||meta.horizontalToSI!==1)throw Error('ZGY mapping requires declared horizontal metres and a WGS84 UTM CRS.')
   }
   if(!geo&&D.bin&&new DataView(D.bin).getUint16(54,D.little)!==1)throw Error('UTM mapping requires declared SEG-Y metres. Check binary bytes 3255–3256.')
   const pts=[]
   let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,base,skipped=0
   for(let j=0;j<D.count;j++){
    let x=val(j,field),y=val(j,field+1)
    if(!Number.isFinite(x+y)||(!x&&!y)){skipped++;continue}
    const units=zgy?1:raw(j,89,2)
    if(geo){
     if(units===2){x/=3600;y/=3600}
     else if(units!==3)throw Error('EPSG 4326 requires coordinate unit 2 (arc seconds) or 3 (decimal degrees).')
     if(Math.abs(x)>180||Math.abs(y)>90){skipped++;continue}
    }else{
     if(units!==1)throw Error('Check coordinate units at byte 89. UTM requires linear XY.')
     if(x<100000||x>900000||y<0||y>10000000){skipped++;continue}
     ;[x,y]=transform.forward([x,y])
     if(!Number.isFinite(x+y)||y< -80||y>84){skipped++;continue}
    }
    base??=x
    x+=360*Math.round((base-x)/360)
    west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y)
    pts.push([x,y])
   }
   if(!pts.length)throw Error('No usable positions. Check the XY pair, scalar, units and region.')
   const mid=(west+east)/2,lat=(south+north)/2,cos=Math.cos(lat*Math.PI/180)
   centre=[(mid+540)%360-180,lat]
   const width=(east-west)*cos,height=north-south,scale=490/Math.max(width,height,1e-9)
   const ctx=detail.getContext('2d')
   ctx.fillStyle='#092238';ctx.fillRect(0,0,600,600)
   ctx.fillStyle='#5be4cc'
   for(const [x,y] of pts)ctx.fillRect(298+(x-mid)*cos*scale,298-(y-lat)*scale,4,4)
   ctx.fillStyle='white';ctx.font='23px monospace';ctx.fillText('TRACE POSITIONS                  N ↑',16,32)
   ctx.fillText('Approx. '+(width*111.2).toFixed(2)+' × '+(height*111.2).toFixed(2)+' km',16,583)
   view.style.width='65%';detail.style.display='block'
   positions=pts;drawEarth(view,centre,1,positions)
   label='EPSG '+id+' · '+(manual?'manual entry':'text header')+' · '+pair.selectedOptions[0].textContent+' · '+pts.length.toLocaleString()+' mapped · '+skipped+' skipped (missing, zero pair or out of range) · extent centre '+lat.toFixed(6)+'° latitude, '+centre[0].toFixed(6)+'° longitude'
   $('earthSummary').textContent=label
   $('earthSave').disabled=false
  }catch(e){$('earthStatus').textContent=e.message}
 }
 code.oninput=()=>{manual=true;reset()}
 pair.onchange=reset
 view.onclick=e=>{
  if(zoom!==1||centre)return
  const rect=view.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*360-180,y=90-(e.clientY-rect.top)/rect.height*180
  reset();manual=true;code.value=''
  if(y< -80||y>84){$('earthStatus').textContent='Outside UTM coverage.';return}
  const zone=Math.min(60,Math.floor((x+180)/6)+1)
  code.value=(y<0?32700:32600)+zone
  $('earthStatus').textContent='Suggested WGS84 UTM '+zone+(y<0?'S':'N')+' near '+y.toFixed(1)+'°, '+x.toFixed(1)+'°. Verify the datum and zone with the supplier before mapping.'
  drawEarth(view,[x,y])
 }
 for(const [key,z] of [['earthGlobal',1],['earthRegion',6],['earthLocal',30]])$(key).onclick=()=>{if(centre)drawEarth(view,centre,zoom=z,positions)}
 $('earthPlot').onclick=plot
 $('earthSave').onclick=()=>{
  const out=document.createElement('canvas');out.width=1800;out.height=600
  const ctx=out.getContext('2d');ctx.drawImage(view,0,0);ctx.drawImage(detail,1200,0)
  surveyLocations.set(D,{code:code.value,field:pair.value,manual,label,image:out.toDataURL()})
  $('earthStatus').textContent='Location confirmed for the client report.'
 }
 if(previous){
  code.value=previous.code;pair.value=previous.field;manual=previous.manual
  plot()
  if(centre)surveyLocations.set(D,previous)
 }else if(hint.code)plot();else drawEarth(view,null)
}
