// Seis3D display settings. Preferences never include survey data.
'use strict'
const themes=[
 // name, canvas, panel, controls, text, muted text, accent, light
 ['Midnight','#0e1116','#161b22','#242e3c','#e6eaf0','#abb7ca','#71baff'],
 ['Abyss','#041220','#081e33','#12334e','#e1f6ff','#9abfd6','#51caff'],
 ['Carbon','#0b0b0e','#19191e','#28282f','#f3f3f6','#b8b8c5','#e3e5ee'],
 ['Aurora','#061916','#0d2823','#173b34','#ebfff8','#a9cdc3','#78f4ab'],
 ['Amethyst','#161124','#241b36','#36284b','#f6ecff','#cab9df','#c2a1ff'],
 ['Copper','#1c1411','#2c211d','#42312a','#fff3e6','#d8bcaa','#ffad66'],
 ['Rosewood','#20111c','#321c2d','#452940','#fff0fa','#e4b9cf','#ff96bc'],
 ['High contrast','#000000','#090909','#191919','#ffffff','#ededed','#ffec36'],
 ['Daylight','#f6f9fc','#ffffff','#e7eef6','#112638','#455e74','#006b80',true],
 ['Ivory','#fffaf0','#fbf4e4','#eee4d0','#392910','#6c553b','#9c4010',true],
 ['Glacier','#eef8ff','#f8fcff','#d7e9f9','#142b4b','#415b77','#174daa',true],
 ['Sage','#edf6ef','#f9fcf9','#dbe9df','#173426','#415e4d','#086345',true],
 ['Lavender','#f4f0fc','#fcfaff','#e9e2f7','#2c2047','#61567c','#6a36af',true],
 ['Paper','#ffffff','#ffffff','#eeeeee','#090909','#343434','#111111',true]
]
const palettes=[
 ['Polar',ramps[0]],['Grayscale',ramps[1]],['Terrain',ramps[2]],['Ember',ramps[3]],
 ['Classic seismic',['#001655','#0644c1','#428dfa','#ffffff','#ff7263','#c50929','#56000a']],
 ['Red · white · blue',['#780010','#df1a32','#ffffff','#135de1','#071f63']],
 ['Black · white · red',['#090909','#696969','#ffffff','#fa6449','#8a0500']],
 ['Blue · white · black',['#002b83','#4c9ad8','#ffffff','#777777','#101010']],
 ['Teal · sand · rust',['#003e4d','#088990','#f8f4de','#da824e','#7a2106']],
 ['Violet · green',['#400568','#a171be','#f8fbfa','#54b991','#005a44']],
 ['Ice · black · fire',['#d8fbff','#2bceee','#174993','#030509','#a51b25','#fc8124','#fff5a5']],
 ['Cyan · black · coral',['#25ebff','#00528e','#070a12','#8c1234','#ff8267']],
 ['Gold · indigo',['#35205b','#544bc5','#fffbf5','#f2b51f','#a14a00']],
 ['Charcoal',['#ffffff','#111111']],
 ['Ocean',['#020925','#003277','#0069a3','#1dc2c1','#ddfff2']],
 ['Forest',['#082d2c','#176958','#60a868','#c9df7f','#ffffdb']],
 ['Viridis',['#440154','#3b528b','#21918c','#5ec962','#fde725']],
 ['Magma',['#000004','#51127c','#b73779','#fc8961','#fcfdbf']],
 ['Plasma',['#0d0887','#7e03a8','#cc4778','#f89540','#f0f921']],
 ['Spectrum',['#43218b','#2348c7','#05b1f3','#13ba71','#ffe120','#ff7800','#980029']],
 ['Fault probability',['#071021','#183a72','#00abae','#ffe92c','#ff4c18','#ffffff']],
 ['Custom',['#163b99','#ffffff','#b11135']]
]
const styles=['Density','Wiggle · line only','Density + wiggle','Positive fill','Negative fill','Two-tone fill','Density + fill','Classic ink']
const prefsKey='seis3d-appearance-04'
let themeIndex=0,theme=themes[0],mapPalette=2,halo='#1c2a39',gridInk='#546783'
let allowOverlap=false,fillOutline=true,strokeSize=1,fillOpacity=.85,baseLines=false,fillColor='auto',lastWiggle=5
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
function mix(a,b,t){
 const end=rgb(b)
 return '#'+rgb(a).map((v,i)=>Math.round(v*(1-t)+end[i]*t).toString(16).padStart(2,'0')).join('')
}
function rememberAppearance(){
 try{localStorage.setItem(prefsKey,JSON.stringify({fillVersion:1,themeIndex,palette:$('palette').selectedIndex,mapPalette,custom:palettes.at(-1)[1],style,lastWiggle,allowOverlap,fillOutline,strokeSize,fillOpacity,baseLines,fillColor,wiggleSpace,wiggleGain}))}catch{}
}
function setTheme(i,save=true){
 themeIndex=i;theme=themes[i]
 document.body.classList.toggle('lightUI',!!theme[7])
 const [name,bg,panel,control,ink,muted,accent,light]=theme
 halo=mix(bg,ink,light?.12:.09);gridInk=mix(bg,ink,.38)
 const vars={bg,panel,control,ink,mut:muted,a:accent,line:mix(panel,ink,i===7?.65:.2),edge:mix(control,ink,.26),tint:mix(panel,accent,.12),hover:mix(panel,accent,.21),on:light?'#ffffff':'#06121d',warning:light?'#8d3b04':'#ffd392'}
 for(const [key,value] of Object.entries(vars))document.body.style.setProperty('--'+key,value)
 document.body.style.colorScheme=light?'light':'dark'
 $('themeToggle').title='Theme · '+name
 if(save){rememberAppearance();paint()}
}
// Store interface choices separately from survey, palette and rendering state.
const uiKey='seis3d.interface.v1'
const uiFonts=['"Segoe UI",system-ui,sans-serif','Arial,"Liberation Sans",sans-serif','Verdana,"DejaVu Sans",sans-serif','"Cascadia Mono",Consolas,"Liberation Mono",monospace']
const layouts=['combined','interpret','rail','ribbon']
const uiOptions={
 layout:['Combined · Grouped tools and two panes','A · Interpretation','B · Focus with tool rail','C · Engineering ribbon'],
 font:['System UI','Arial','Verdana','Monospace'],
 size:['12 px','13 px','14 px','15 px','16 px'],
 digits:['Monospace','Interface font'],
 density:['Compact','Standard','Spacious'],
 toolbar:['Adaptive labels','Icons only'],
 rows:['Ruled','Alternating bands']
}
const uiDefaults={layout:0,font:0,size:1,digits:0,density:1,toolbar:0,rows:0}
let uiState={...uiDefaults}
function applyInterface(values){
 const b=document.body,s=b.style
 s.setProperty('--ui',uiFonts[values.font])
 s.setProperty('--type',12+values.size+'px')
 s.setProperty('--digits',values.digits?'var(--ui)':uiFonts[3])
 s.setProperty('--field',[24,28,34][values.density]+'px')
 s.setProperty('--space',[4,7,10][values.density]+'px')
 const layout=layouts[values.layout]
 if(b.dataset.layout!==layout){
  b.dataset.layout=layout
  b.dispatchEvent(new Event('workspacechange'))
 }
 b.classList.toggle('iconTools',values.toolbar===1)
 b.classList.toggle('banded',values.rows===1)
}
function loadInterface(){
 try{
  const saved=JSON.parse(localStorage.getItem(uiKey))
  for(const [key,list] of Object.entries(uiOptions)){
   if(Number.isInteger(saved?.[key])&&list[saved[key]])uiState[key]=saved[key]
  }
 }catch{}
 applyInterface(uiState)
}
function setupNav(interfacePage){
 return `<div class=setupNav aria-label="Setup pages">
 <button aria-pressed="${interfacePage}" onclick="interfacePanel()">Interface</button>
 <button aria-pressed="${!interfacePage}" onclick="workstationPanel()">Installation &amp; offline</button></div>`
}
function interfacePanel(){
 const initial=themeIndex
 const field=(key,label)=>'<label>'+label+choice('ui_'+key,uiOptions[key],uiState[key])+'</label>'
 panel('Workstation setup',setupNav(true)+`
 <label class=singleField>Workspace layout ${choice('ui_layout',uiOptions.layout,uiState.layout)}</label>
 <small id=layoutHelp></small>
 <h3>Appearance</h3>
 <div class=fields>
 <label>Theme ${choice('ui_theme',themes.map(t=>t[0]),initial)}</label>
 ${field('density','Control spacing')}
 ${field('font','Interface font')}${field('size','Text size')}
 ${field('digits','Numeric values')}${field('rows','Table rows')}
 </div>
 <h3>Command display</h3>
 <div class=fields>${field('toolbar','Command bar')}
 <div class=typeSample aria-label="Type preview">Inline <b>1063</b> <span>664 ms</span></div></div>
 <p>Changes preview immediately. Save to keep them on this device. Seismic and map palettes stay independent.</p>
 <div class=actions><button id=uiDefaults>Restore defaults</button><button class=push onclick="closeLab()">Cancel</button><button class=primary id=uiSave>Save settings</button></div>`)
 const body=lab.querySelector('.windowBody')
 const draft={...uiState}
 let saved=false
 function preview(){
  for(const key of Object.keys(uiOptions))draft[key]=num('ui_'+key)
  applyInterface(draft);setTheme(num('ui_theme'),false);paint()
 }
 const explainLayout=()=>{$('layoutHelp').textContent=[
  'Grouped commands above the survey explorer and display inspector.',
  'Compact commands with survey and display panes on opposite sides.',
  'Vertical tools and a larger display. Press F9 to bring back the explorer.',
  'Large tool icons with slice positions above the viewport and properties on the left.'
 ][num('ui_layout')]+' You can change the suggested theme below.'}
 explainLayout()
 body.onchange=e=>{
  if(e.target===$('ui_layout')){
   $('ui_theme').value=[0,8,2,11][num('ui_layout')]
   explainLayout()
  }
  preview()
 }
 $('uiDefaults').onclick=()=>{
  for(const [key,value] of Object.entries(uiDefaults))$('ui_'+key).value=value
  $('ui_theme').value=0;explainLayout();preview()
 }
 function revert(){
  if(saved)return
  saved=true
  applyInterface(uiState);setTheme(initial,false);paint()
 }
 // Native Escape and programmatic closes both discard a preview.
 lab.addEventListener('close',function finish(){
  if(body.isConnected&&lab.open)return
  lab.removeEventListener('close',finish)
  revert()
 })
 const tabs=body.querySelectorAll('.setupNav button')
 tabs[0].onclick=null
 tabs[1].onclick=()=>{revert();workstationPanel()}
 $('uiSave').onclick=()=>{
  preview()
  try{localStorage.setItem(uiKey,JSON.stringify(draft))}
  catch{return warn('Preferences could not be saved. Check local storage permissions.')}
  uiState=draft;saved=true;rememberAppearance();closeLab();say('Workstation settings saved')
 }
}
function themePanel(){
 panel('App theme','<p>Choose a workspace color. Seismic amplitudes and map colors stay independent.</p><div class="samples themes">'+themes.map(([name,bg,panel,ctrl,ink,mut,accent],i)=>
 '<button aria-pressed="'+(i===themeIndex)+'" onclick="setTheme('+i+');themePanel()"><span style="background:'+bg+'"><i style="background:'+panel+';border-right:1px solid '+ctrl+'"></i><svg viewBox="0 0 100 36" aria-hidden="true"><path fill="none" stroke="'+accent+'" stroke-width="2" d="M0 19h10l4 -5 5 10 7 -20 7 27 6 -19 7 10 6 -5 8 2 6 -7 6 14 6 -20 6 17 5 -4h11"/></svg></span>'+name+'</button>').join('')+'</div>')
}
function gradient(colors){return 'linear-gradient(90deg,'+colors.join(',')+')'}
function palettePanel(map=false){
 let current=map?mapPalette:$('palette').selectedIndex
 panel(map?'Map palette':'Seismic palette','<p>Choose a ramp from low to high. '+(map?'The map has its own palette.':'Reverse polarity in Amplitude display also reverses wiggle direction.')+'</p><div class="samples palettes">'+palettes.map(([name,colors],i)=>
 '<button aria-pressed="'+(current===i)+'" onclick="setPalette('+i+','+map+');closeLab()"><span style="background:'+gradient(colors)+'"></span>'+name+'</button>').join('')+'</div><h3>Custom gradient</h3><div class=row>'+['Low','Center','High'].map((k,i)=>'<label>'+k+' <input type=color id=stop'+i+' value="'+palettes.at(-1)[1][i]+'"></label>').join('')+'<button onclick="customRamp('+map+')">Use custom</button></div>')
}
function customRamp(map){
 const stops=[0,1,2].map(i=>$('stop'+i).value)
 palettes.at(-1)[1]=ramps[ramps.length-1]=stops
 setPalette(palettes.length-1,map);closeLab()
}
function setPalette(i,map=false){
 if(map)mapPalette=i
 else $('palette').selectedIndex=i
 refreshSwatches();rememberAppearance();paint()
}
function refreshSwatches(){
 let colors=ramps[$('palette').selectedIndex].slice()
 if($('flip').checked)colors.reverse()
 $('legend').style.background=gradient(colors)
 $('colorKey').style.background=gradient(tab===4?ramps[mapPalette]:colors)
 $('colorKey').title=(tab===4?'Map':'Seismic')+' palette · '+palettes[tab===4?mapPalette:$('palette').selectedIndex][0]
}
// Fit only on entry. A single display multiplier preserves relative amplitudes.
// Keep it out of survey data, the density gain and saved preferences.
let fitPending=true,fillBoost=1
function prepareFill(){
 fitPending=style>=3
 fillBoost=1
 if(fitPending&&fillOpacity<.1)fillOpacity=.85
}
function fitLobes(m,n,get,step){
 const sample=[]
 const sign=$('flip').checked?-1:1
 // Sample the same traces as the renderer, with a bounded number of values.
 const dx=step*Math.max(1,Math.ceil(m/(256*step)))
 const dz=Math.max(1,Math.ceil(n/256))
 for(let x=0;x<m;x+=dx)for(let z=0;z<n;z+=dz){
  const v=sign*get(x,Math.min(n-1,z+(Math.imul(z/dz+1,2654435761)>>>0)%dz))
  if(!Number.isFinite(v)||!v)continue
  if(style===4?v<0:style===3||style===7?v>0:true)sample.push(Math.abs(v))
 }
 if(!sample.length)return 1
 sample.sort((a,b)=>a-b)
 const ratio=sample[Math.floor(.95*sample.length)]*wiggleGain/limit
 return ratio>0&&ratio<.6?1/ratio:1
}
function toggleWiggle(){
 if(tab!==1||sectionType===4){
  if(sectionType===4)sectionType=volume?0:3
  style=lastWiggle;prepareFill();switchTab(1)
 }else setStyle(style?0:lastWiggle)
}
function setStyle(i){
 style=i;if(style)lastWiggle=i
 prepareFill()
 syncAppearance();paint();rememberAppearance()
}
function syncAppearance(){
 const vertical=tab===1&&sectionType!==4
 if(vertical&&style&&$('wigControls').hidden)$('wigControls').closest('aside').scrollTop=0
 $('wigControls').hidden=!(vertical&&style)
 $('quickWig').setAttribute('aria-pressed',String(!!(vertical&&style)))
 $('quickWig').hidden=![0,1,5].includes(tab)
 if($('renderStyle'))$('renderStyle').selectedIndex=style
 if(!vertical)$('wigNote').textContent=''
 if(vertical&&style){
  for(let [id,v] of [['swing',wiggleGain],['spacing',wiggleSpace],['stroke',strokeSize],['strength',Math.round(fillOpacity*100)]]){
   if(id==='swing'){$(id).min=.01;$(id).step=.01;$(id).max=Math.max(4,v)}
   if(id==='spacing')$(id).max=Math.max(60,v)
   $(id).value=v
  }
  $('bases').checked=baseLines;$('fillInk').value=fillColor
  $('lobeMode').value=style===2?'1':String(style)
  $('overlap').checked=allowOverlap
  $('fillOutline').checked=fillOutline
  $('fillOptions').hidden=style<3
  $('inkOptions').hidden=style===7
 }
 refreshSwatches()
}
function wigSettings(){
 wiggleSpace=num('spacing');wiggleGain=num('swing');strokeSize=num('stroke')
 allowOverlap=$('overlap').checked
 fillOutline=$('fillOutline').checked
 fillOpacity=num('strength')/100;baseLines=$('bases').checked;fillColor=$('fillInk').value
 syncAppearance();rememberAppearance();paint()
}
function wigDefaults(){
 allowOverlap=false;fillOutline=true;wiggleGain=1;wiggleSpace=12;strokeSize=1;fillOpacity=.85;fillColor='auto';baseLines=false
 prepareFill();syncAppearance();rememberAppearance();paint()
}
// Split lobes at interpolated zero crossings. A missing sample terminates the path.
function drawWiggles(a,b,w,h,m,n,get,options){
 // The survey panes share one fixed scale. Keep their rendering independent
 // of display fitting and fill preferences in the full section editor.
 const kind=options?.kind??style,spacingPx=options?.spacing??wiggleSpace
 const opacity=options?.opacity??fillOpacity,stroke=options?.stroke??strokeSize
 const overlay=kind===2||kind===6,classic=kind===7
 const step=Math.max(1,Math.ceil(m*spacingPx/w)),pitch=step*w/m,dy=h/n
 // Reserve half the displayed trace spacing for each polarity.
 const separate=kind>=3&&(options||!allowOverlap)
 const swing=separate ? .46 : .78
 if(!options&&fitPending&&kind>=3){
  fillBoost=fitLobes(m,n,get,step)
  fitPending=false
 }
 const scale=($('flip').checked?-1:1)*pitch*swing*(options?1:wiggleGain*fillBoost)/limit
 // Once several samples share a pixel, preserve each sign independently.
 const pixels=c.getTransform().d
 const filled=kind>=3&&opacity>0
 const dense=filled&&dy*pixels<1
 const first=Math.max(0,Math.floor(-b/dy)-1),last=Math.min(n-1,Math.ceil((L-b)/dy)+1)
 const ink=classic?'#101010':overlay?'#111823':theme[4]
 const colors=fillColor==='theme'?[theme[6],theme[7]?'#b22449':'#ff8977']:fillColor==='mono'?[ink,ink]:fillColor==='redblue'?['#db392f','#286ad5']:[ramps[$('palette').selectedIndex].at(-1),ramps[$('palette').selectedIndex][0]]
 // Palette endpoints can disappear against the section background.
 if(options||fillColor==='auto'){
  const pair=theme[7]||overlay?['#c32537','#1456be']:['#ff7869','#5cbaff']
  colors[0]=pair[0];colors[1]=pair[1]
 }
 if(classic)colors[0]=ink
 const fillPos=kind>=3&&kind!==4,fillNeg=[4,5,6].includes(kind)
 c.save();c.beginPath();c.rect(a,b,w,h);c.clip()
 if(classic){c.fillStyle='#fff';c.fillRect(a,b,w,h)}
 c.lineJoin='round';c.lineCap='round'
 for(let x=0;x<m;x+=step){
  const cx=a+(x+.5)*w/m
  if(cx<-pitch*wiggleGain*2||cx>W+pitch*wiggleGain*2)continue
  if(separate){
   c.save();c.beginPath();c.rect(cx-pitch/2,b,pitch,h);c.clip()
  }
  if(!options&&baseLines){c.globalAlpha=.24;c.lineWidth=.75;line([cx,b],[cx,b+h],ink);c.globalAlpha=1}
  const curve=new Path2D(),pos=new Path2D(),neg=new Path2D()
  let prior=null,y0=0,lobe=null
  let row=-1,high=0,low=0
  function flushRow(){
   if(fillPos&&high>0)pos.rect(cx,row/pixels,high,1/pixels)
   if(fillNeg&&low<0)neg.rect(cx,row/pixels,low,1/pixels)
   high=low=0
  }
  function close(y){if(lobe){lobe.lineTo(cx,y);lobe.closePath();lobe=null}}
  for(let z=first;z<=last;z++){
   let v=get(x,z)*scale,y=b+(z+.5)*dy
   if(!Number.isFinite(v)){close(y0);prior=null;continue}
   if(prior===null)curve.moveTo(cx+v,y)
   else curve.lineTo(cx+v,y)
   if(dense){
    const next=Math.floor(y*pixels)
    if(row!==next){flushRow();row=next}
    high=Math.max(high,v);low=Math.min(low,v)
   }else if(filled){
    let crossing=y
    if(prior!==null&&prior*v<0)crossing=y0+(y-y0)*prior/(prior-v)
    if(v===0||prior!==null&&prior*v<0)close(crossing)
    if(v>0&&fillPos||v<0&&fillNeg){
     if(!lobe){lobe=v>0?pos:neg;lobe.moveTo(cx,prior===0?y0:crossing)}
     lobe.lineTo(cx+v,y)
    }
   }
   prior=v;y0=y
  }
  if(dense)flushRow()
  else close(y0)
  function outline(){
   // A solid stroke or halo can cover a whole lobe on compressed sections.
   c.globalAlpha=filled?Math.min(1,dy/stroke):1
   if(overlay&&!dense){c.strokeStyle='#ffffff99';c.lineWidth=stroke+1.1;c.stroke(curve)}
   c.strokeStyle=ink;c.lineWidth=stroke;c.stroke(curve)
   c.globalAlpha=1
  }
  // Paint the area last so a thick line cannot erase a narrow lobe.
  if(!filled||fillOutline||options)outline()
  if(filled){
   c.globalAlpha=opacity
   if(fillPos){c.fillStyle=colors[0];c.fill(pos)}
   if(fillNeg){c.fillStyle=colors[1];c.fill(neg)}
   c.globalAlpha=1
  }
  if(separate)c.restore()
 }
 c.restore()
 if(options)return step
 const spacing=step>1?'Every '+step+' traces':'All traces drawn'
 const info=dense?' · Peak fill per pixel · zoom vertically for detail':kind>=3&&!opacity?' · Fill opacity is 0%':''
 $('wigNote').textContent=spacing+info+(fillBoost>1?' · Display fit ×'+Number(fillBoost.toPrecision(3)):'')
}
function loadAppearance(){
 loadInterface()
 let pref={}
 try{pref=JSON.parse(localStorage.getItem(prefsKey))||{}}catch{}
 const between=(k,l,h,f)=>Number.isFinite(pref[k])&&pref[k]>=l&&pref[k]<=h?pref[k]:f
 const idx=(k,items,f)=>Number.isInteger(pref[k])&&items[pref[k]]?pref[k]:f
 if(Array.isArray(pref.custom)&&pref.custom.length===3&&pref.custom.every(v=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)))palettes.at(-1)[1]=pref.custom
 $('palette').replaceChildren()
 palettes.forEach(([name,colors],i)=>{ramps[i]=colors;$('palette').add(new Option(name,i))})
 $('palette').selectedIndex=idx('palette',palettes,0)
 mapPalette=idx('mapPalette',palettes,2)
 style=idx('style',styles,0);lastWiggle=idx('lastWiggle',styles,5)||5
 wiggleSpace=between('wiggleSpace',1,200,12);wiggleGain=between('wiggleGain',.01,50,1)
 strokeSize=between('strokeSize',.25,3,1);fillOpacity=between('fillOpacity',0,1,.85)
 allowOverlap=pref.allowOverlap===true
 fillOutline=pref.fillOutline!==false
 baseLines=pref.baseLines===true
 if(['auto','palette','redblue','theme','mono'].includes(pref.fillColor))fillColor=pref.fillColor==='palette'&&!pref.fillVersion?'auto':pref.fillColor
 prepareFill()
 setTheme(idx('themeIndex',themes,0),false)
 $('palette').oninput=()=>setPalette($('palette').selectedIndex)
 $('flip').oninput=()=>{refreshSwatches();paint()}
 for(const field of $('wigControls').querySelectorAll('input[type=number]')){
  field.onkeydown=e=>{
   // Keep the original single-step and endpoint shortcuts for wiggle editing.
   if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey){
    e.preventDefault()
    if(e.key==='Home')field.value=field.min
    if(e.key==='End')field.value=field.max
    if(e.key==='ArrowLeft')field.stepDown()
    if(e.key==='ArrowRight')field.stepUp()
    wigSettings()
   }
   if(e.key==='Escape')syncAppearance()
   if(e.key==='Enter'||e.key==='Escape')field.blur()
  }
  field.onchange=()=>field.value&&field.validity.valid?wigSettings():syncAppearance()
 }
 $('wigControls').oninput=e=>{
  if(e.target.type==='number')return
  if(e.target.id!=='lobeMode')return wigSettings()
  const mode=num('lobeMode')
  setStyle(mode===1&&[2,6].includes(style)?2:mode)
 }
 document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,textarea')||lab.open||$('dlg').open||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return
  if(e.key.toLowerCase()==='w')toggleWiggle()
 })
}
loadAppearance()

// Workstation commands share the same actions and data guards as the toolbars.
const syncDesktop=(()=>{
 const popup=$('popup'),menus=$('menus'),stage=$('stage'),split=$('splitter')
 const paths={
  cube:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
  section:'M2 4h20v16H2z M5 7v10m4-10 2 4-2 3 1 3m4-10v10m4-10v10',
  text:'M5 2h10l4 4v16H5z M9 9h6M9 13h6M9 17h4',
  table:'M2 4h20v16H2z M2 9h20M2 14h20M8 4v16m7-16v16',
  map:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3z M9 3v15m6-12v15',
  trace:'M1 12h5l3-9 5 18 3-13 2 4h4',
  scan:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M4 12h16',
  folder:'M2 6V4h8l2 3h10v13H2z M2 10h20',
  info:'M12 7h.1 M11 11h1v6h1 M12 2a10 10 0 1 0 .01 0',
  compare:'M3 4h7v16H3z M14 4h7v16h-7z',
  layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  view:'M2 4h20v13H2z M12 17v4M7 21h10',
  filter:'M2 4h20l-8 9v6l-4 2v-8z',
  qc:'M3 4h18v16H3z M6 12l4 4 8-9',
  process:'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z',
  spectrum:'M2 20h20M5 17v-5m4 5V4m4 13V7m4 10v-4m4 4v-2',
  export:'M4 13v8h16v-8M12 15V2m-5 5 5-5 5 5',
  edit:'M3 21l1-5L17 3l4 4-13 13z M14 6l4 4',
  line:'M2 17l6-9 8 6 6-11M6 6h4v4H6zM14 12h4v4h-4z'
 }
 const icon=id=>'<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>'
 const views=['cube','section','text','table','map','trace']
 const pinnedKey='seis3d.pinnedMethods'
 let pinned=new Set()
 try{
  const saved=JSON.parse(localStorage.getItem(pinnedKey))
  if(Array.isArray(saved))pinned=new Set(saved.filter(i=>Number.isInteger(i)&&attributeNames[i]))
 }catch{}
 const filter=$('toolQuery'),pins=$('toolPins'),shelf=$('toolList')
 const aliases={0:'bandpass filter polarity demean taper',16:'automatic gain control',17:'coherence',11:'coherence',18:'fault',19:'fault',12:'frequency',13:'frequency'}
 const groupsById=['process','qc','trace','spectrum','section','cube']
 methodGroups.forEach(([title,...ids],i)=>{
  const group=document.createElement('div')
  group.innerHTML='<h3>'+icon(groupsById[i])+title+'</h3>'
  for(const id of ids){
   const name=methodLabels[id]||attributeNames[id]
   const row=document.createElement('div')
   row.className='toolRow'
   row.dataset.id=id
   row.dataset.terms=[title,name,attributeNames[id],aliases[id]].join(' ').toLowerCase()
   row.innerHTML='<button data-open="'+id+'">'+name+'</button><button data-pin="'+id+'" aria-label="Pin '+name+'"><svg class=glyph viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7"><path d="M12 2 15 9 22 9 16.5 14 18 21 12 17 6 21 7.5 14 2 9 9 9Z"/></svg></button>'
   row.firstChild.onclick=()=>processPanel(id!==0,id)
   row.lastChild.onclick=()=>{
    if(pinned.has(id))pinned.delete(id);else pinned.add(id)
    try{localStorage.setItem(pinnedKey,JSON.stringify([...pinned]))}catch{say('Pins are temporary on this device.')}
    refreshShelf()
    if(row.hidden)pins.focus()
   }
   group.append(row)
  }
  shelf.append(group)
 })
 function refreshShelf(){
  if($('toolShelf').hidden)return
  const words=filter.value.toLowerCase().trim().split(/\s+/)
  const onlyPins=pins.getAttribute('aria-pressed')==='true'
  let count=0
  for(const group of shelf.children){
   let visible=0
   for(const row of group.querySelectorAll('.toolRow')){
    const id=+row.dataset.id,active=pinned.has(id),needsGrid=[11,14,15,18].includes(id)&&!volume
    row.hidden=(onlyPins&&!active)||!words.every(word=>row.dataset.terms.includes(word))
    row.firstChild.disabled=D.preview||needsGrid
    row.firstChild.title=needsGrid?'Requires a 3D grid':attributeNames[id]
    row.lastChild.setAttribute('aria-pressed',active)
    row.lastChild.title=active?'Remove pin':'Pin method'
    if(!row.hidden)visible++
   }
   group.hidden=!visible
   count+=visible
  }
  $('toolTotal').textContent=count?count+' method'+(count===1?'':'s'):onlyPins&&!pinned.size?'Select a star to pin a method.':'No matching methods'
 }
 filter.oninput=refreshShelf
 filter.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();shelf.querySelector('.toolRow:not([hidden]) button:enabled[data-open]')?.click()}
 }
 pins.onclick=()=>{pins.setAttribute('aria-pressed',pins.getAttribute('aria-pressed')!=='true');refreshShelf()}
 function showShelf(open){
  $('surveyPages').hidden=open
  $('toolShelf').hidden=!open
  $('browseViews').setAttribute('aria-pressed',!open)
  $('browseTools').setAttribute('aria-pressed',open)
  if(open){refreshShelf();filter.select();filter.focus()}
 }
 $('browseViews').onclick=()=>showShelf(false)
 $('browseTools').onclick=()=>showShelf(true)
 const tools=[...$('bench').querySelectorAll('button')]
 const glyphs=['scan','folder','info','map','compare','layers','view','filter','qc','process','cube','spectrum','layers','export','edit','line']
 tools.forEach((el,i)=>{
  const label=el.textContent
  el.title=label.replace(' (0)','');el.setAttribute('aria-label',el.title)
  const span=document.createElement('span')
  span.append(...el.childNodes);el.innerHTML=icon(glyphs[i]);el.append(span)
 })
 for(const [i,name] of [[0,'Survey'],[3,'Interpretation'],[7,'Quality control'],[9,'Analysis'],[13,'Delivery']]){
  tools[i].dataset.group=name
 }
 const narrow=matchMedia('(max-width:700px)')
 function width(w){
  w=Math.min(420,Math.max(224,Math.round(w)))
  document.documentElement.style.setProperty('--dock',w+'px')
  split.setAttribute('aria-valuenow',w)
 }
 const rail=()=>document.body.dataset.layout==='rail'
 const dockKey=()=>rail()?'seis3d.railDock':'seis3d.dock'
 function storeDock(){
  try{localStorage.setItem(dockKey(),JSON.stringify([+split.getAttribute('aria-valuenow'),document.body.classList.contains('focusDisplay')]))}catch{}
 }
 function hide(flag,persist=true){
  document.body.classList.toggle('focusDisplay',flag)
  $('toggleDock').setAttribute('aria-expanded',!flag)
  if(persist)storeDock()
 }
 function toggle(){hide(!document.body.classList.contains('focusDisplay'))}
 const wide=matchMedia('(min-width:1180px)'),right=$('rightSplit')
 const inspect=$('inspectToggle'),fields=$('displayFields')
 $('toggleDock').innerHTML='<svg class="glyph" aria-hidden="true" viewBox="0 0 20 18" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 2h18v14H1zM7 2v14"/></svg>'
 inspect.innerHTML=$('toggleDock').innerHTML.replace('M7','M13')
 const ribbon=()=>document.body.dataset.layout==='ribbon'
 const separate=()=>wide.matches&&!ribbon()
 function placeFields(){
  const active=document.activeElement,axes=$('axes')
  if(separate())$('inspector').append(fields)
  else $('importFields').before(fields)
  if(wide.matches&&ribbon())$('sliceStrip').append(axes)
  else $('modeRow').before(axes)
  if(fields.contains(active)||axes.contains(active)){
   if(active.offsetWidth)active.focus({preventScroll:true})
   else stage.focus()
  }
 }
 wide.addEventListener('change',placeFields)
 function properties(w,hidden){
  w=Math.min(360,Math.max(232,Math.round(w)))
  document.documentElement.style.setProperty('--inspect',w+'px')
  right.setAttribute('aria-valuenow',w)
  document.body.classList.toggle('hideInspector',hidden)
  inspect.setAttribute('aria-expanded',!hidden)
 }
 function saveProperties(){
  try{localStorage.setItem('seis3d.inspector',JSON.stringify([+right.getAttribute('aria-valuenow'),inspect.getAttribute('aria-expanded')==='false']))}catch{}
 }
 function showProperties(){
  properties(+right.getAttribute('aria-valuenow'),inspect.getAttribute('aria-expanded')==='true')
  saveProperties()
 }
 properties(252,false)
 try{
  const [w,h]=JSON.parse(localStorage.getItem('seis3d.inspector'))
  if(Number.isFinite(w))properties(w,h===true)
 }catch{}
 inspect.onclick=showProperties
 $('inspectClose').onclick=()=>{showProperties();inspect.focus()}
 right.onpointerdown=e=>{
  if(e.button===0){right.setPointerCapture(e.pointerId);right.classList.add('resizing')}
 }
 right.onpointermove=e=>{
  if(right.hasPointerCapture(e.pointerId))properties(document.documentElement.clientWidth-e.clientX,false)
 }
 right.onlostpointercapture=()=>{right.classList.remove('resizing');saveProperties()}
 right.ondblclick=()=>{properties(252,false);saveProperties()}
 function defaults(){width(264);hide(false);properties(252,false);saveProperties()}
 function restoreLayout(){
  let w=264,collapsed=rail()&&wide.matches
  try{
   const data=JSON.parse(localStorage.getItem(dockKey()))
   if(Array.isArray(data)&&Number.isFinite(data[0])){
    w=data[0];collapsed=data[1]===true
   }
  }catch{}
  width(w);hide(collapsed,false);placeFields()
 }
 document.body.addEventListener('workspacechange',restoreLayout)
 restoreLayout()
 // Workspace profiles describe only the shell. Survey bookmarks remain separate.
 const profileKey='seis3d.desktops.v1'
 function desktopProfiles(){
  function capture(){
   return {ui:{...uiState},theme:themeIndex,left:+split.getAttribute('aria-valuenow'),
    right:+right.getAttribute('aria-valuenow'),collapsed:document.body.classList.contains('focusDisplay'),
    hidden:inspect.getAttribute('aria-expanded')==='false'}
  }
  function valid(p){
   return typeof p?.name==='string'&&p.name.trim()&&p.name.length<=40&&
    Number.isInteger(p.theme)&&!!themes[p.theme]&&
    Number.isInteger(p.left)&&p.left>=224&&p.left<=420&&
    Number.isInteger(p.right)&&p.right>=232&&p.right<=360&&
    typeof p.collapsed==='boolean'&&typeof p.hidden==='boolean'&&
    Object.entries(uiOptions).every(([key,list])=>Number.isInteger(p.ui?.[key])&&!!list[p.ui[key]])
  }
  const current=capture()
  let profiles=[],raw
  try{
   raw=localStorage.getItem(profileKey)
   if(raw!==null)profiles=JSON.parse(raw)
   if(!Array.isArray(profiles)||profiles.length>12||!profiles.every(valid))throw Error()
  }catch{return panel('Desktop layouts','<p>Saved layouts could not be read. Check browser storage permissions and data.</p>')}
  panel('Desktop layouts',`
   <div id=profileDesk>
    <div class=profileSave><input id=profileName aria-label="New layout name" maxlength=40 placeholder="New layout name">
    <button id=profileAdd>Save current layout</button></div>
    <div class=profileGrid>
     <div><h3 id=profileCount></h3><div id=profileList role=group aria-label="Saved layouts"></div></div>
     <div><h3>Workspace comparison</h3>
      <table><thead><tr><th>Setting</th><th>Current</th><th>Selected</th></tr></thead><tbody id=profileDetails></tbody></table>
     </div>
    </div>
    <small>Stored on this device. Applying a layout also sets the next startup appearance. Survey data, cursor and seismic colors stay unchanged. Properties share the explorer below 1180 px and in ribbon mode.</small>
    <div class=actions><button id=profileRemove>Delete</button><button id=profileUpdate>Replace with current</button>
     <button class=push onclick="closeLab()">Close</button><button class=primary id=profileApply>Apply layout</button></div>
   </div>`)
  const list=$('profileList'),name=$('profileName'),remove=$('profileRemove'),update=$('profileUpdate')
  let selected=0,pending=''
  function describe(p){
   const u=p.ui
   return [['Combined','Interpretation','Focus rail','Engineering ribbon'][u.layout],themes[p.theme][0],
    uiOptions.font[u.font]+' · '+uiOptions.size[u.size],uiOptions.density[u.density],
    uiOptions.toolbar[u.toolbar],uiOptions.digits[u.digits],uiOptions.rows[u.rows],
    p.collapsed?'Hidden':p.left+' px',p.hidden?'Hidden':p.right+' px']
  }
  function resetConfirm(){
   pending='';remove.textContent='Delete';update.textContent='Replace with current';warn('')
  }
  function draw(){
   resetConfirm()
   const saved=profiles[selected]
   $('profileCount').textContent='Saved layouts · '+profiles.length+' / 12'
   remove.disabled=update.disabled=$('profileApply').disabled=!saved
   $('profileAdd').disabled=profiles.length>=12
   list.replaceChildren()
   if(!saved)list.textContent='Name your current layout to save it here.'
   profiles.forEach((p,i)=>{
    const b=document.createElement('button')
    b.textContent=p.name;b.setAttribute('aria-pressed',i===selected)
    b.onclick=()=>{selected=i;draw();list.children[i].focus()}
    b.onkeydown=e=>{
     if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();list.children[(i+(e.key==='ArrowDown'?1:-1)+profiles.length)%profiles.length].click()
     }else if(e.key==='Enter'){e.preventDefault();$('profileApply').click()}
    }
    list.append(b)
   })
   const before=describe(current),after=saved?describe(saved):[],body=$('profileDetails')
   body.replaceChildren()
   ;['Layout','Theme','Type','Spacing','Toolbar','Numbers','Table rows','Explorer','Properties'].forEach((label,i)=>{
    const row=body.insertRow()
    row.insertCell().textContent=label
    row.insertCell().textContent=before[i]
    const cell=row.insertCell()
    cell.textContent=after[i]??'—'
    if(saved&&before[i]!==after[i])cell.className='changedSetting'
   })
  }
  function save(next,index){
   try{
    if(localStorage.getItem(profileKey)!==raw)return warn('Layouts changed in another window. Close and reopen this list.')
    const json=JSON.stringify(next)
    localStorage.setItem(profileKey,json);raw=json
   }catch{return warn('Cannot save layouts. Check storage permissions and space.')}
   profiles=next;selected=index;name.value='';draw()
   list.children[index]?.focus()
  }
  $('profileAdd').onclick=()=>{
   const label=name.value.trim()
   if(!label)return warn('Enter a layout name.')
   if(profiles.some(p=>p.name.toLowerCase()===label.toLowerCase()))return warn('Name already used. Select that layout to replace it.')
   save([...profiles,{...current,name:label}],profiles.length)
  }
  name.oninput=resetConfirm
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('profileAdd').click()}}
  for(const action of [remove,update])action.onclick=()=>{
   const deleting=action===remove
   if(pending!==action){
    resetConfirm();pending=action;action.textContent=deleting?'Confirm delete':'Confirm replacement'
    return warn((deleting?'Delete ':'Replace ')+profiles[selected].name+'? Click again to confirm.')
   }
   const next=profiles.slice()
   if(deleting)next.splice(selected,1)
   else next[selected]={...current,name:profiles[selected].name}
   save(next,Math.max(0,Math.min(selected,next.length-1)))
  }
  $('profileApply').onclick=()=>{
   const p=profiles[selected]
   const settings=Object.fromEntries(Object.keys(uiOptions).map(k=>[k,p.ui[k]]))
   // Persist only the theme in the appearance record. Preserve survey display preferences.
   const undo=[]
   try{
    if(localStorage.getItem(profileKey)!==raw)return warn('Layouts changed in another window. Close and reopen this list.')
    const pref=JSON.parse(localStorage.getItem(prefsKey)||'{}')
    const writes=[
     [uiKey,settings],
     [layouts[settings.layout]==='rail'?'seis3d.railDock':'seis3d.dock',[p.left,p.collapsed]],
     ['seis3d.inspector',[p.right,p.hidden]],
     [prefsKey,{...pref,themeIndex:p.theme}]
    ]
    for(const [key,value] of writes){
     const old=localStorage.getItem(key)
     localStorage.setItem(key,JSON.stringify(value))
     undo.push([key,old])
    }
   }catch{
    try{
     for(const [key,old] of undo.reverse()){
      if(old===null)localStorage.removeItem(key)
      else localStorage.setItem(key,old)
     }
    }catch{return warn('Startup settings partially saved. Check browser storage before restarting.')}
    return warn('Cannot save startup settings. Check storage permissions and space.')
   }
   uiState=settings;applyInterface(settings);setTheme(p.theme,false)
   width(p.left);hide(p.collapsed,false);properties(p.right,p.hidden)
   closeLab();paint();stage.focus();say('Desktop layout applied')
  }
  draw()
  if(profiles.length)list.firstChild.focus()
  else name.focus()
 }
 $('hideDock').onclick=()=>{hide(true);$('toggleDock').focus()}
 $('toggleDock').onclick=toggle
 split.onpointerdown=e=>{
  if(e.button!==0)return
  split.setPointerCapture(e.pointerId);split.classList.add('resizing')
 }
 split.onpointermove=e=>{if(split.hasPointerCapture(e.pointerId))width(e.clientX-$('dock').getBoundingClientRect().left)}
 split.onlostpointercapture=()=>{split.classList.remove('resizing');storeDock()}
 split.ondblclick=defaults
 const entry=(label,run,hint='',disabled=false)=>({label,run,hint,disabled})
 const tool=i=>entry(tools[i].textContent,()=>tools[i].click(),'',!!D.preview||tools[i].disabled)
 const view=i=>entry($('tabs').children[i].textContent,()=>switchTab(i),'',$('tabs').children[i].disabled)
 const section=(k,label)=>entry(label,()=>{sectionType=k;switchTab(1)},'',k===2?!shots.length:k!==3&&!volume)
 const slices=()=>[section(0,'Inline'),section(1,'Crossline'),section(4,'Time / sample slice')]
 const mode=(i,label)=>entry(label,()=>{$('mode').selectedIndex=i;switchTab(0)},'',!volume)
 const modes=()=>['Intersecting slices','Solid block','Linked sections','GPU volume','Survey review'].map((label,i)=>mode(i,label))
 const grid=()=>entry('Grid QC…',()=>{switchTab(4);mapTools()},'',D.shape||D.preview)
 const display=()=>[entry('Zoom in',()=>scale(1.25)),entry('Zoom out',()=>scale(.8)),entry('Reset view',()=>reset(),'Home'),null,
  entry('Color palette…',()=>palettePanel(tab===4)),tool(6),entry('Save display PNG',()=>snapshot())]
 const groups={
  File:()=>[entry('Open survey…',()=>$('file').click(),'Ctrl+O'),tool(1),entry('Local cache…',library),
   entry('Cache current survey',saveCache,'',$('save').disabled),null,tool(13),entry('Export display as PNG…',imagePanel,'',[2,3].includes(tab)),entry('Demo surveys…',demoChoices),null,entry('Workstation setup…',interfacePanel,'Ctrl+,')],
  Survey:()=>[tool(0),tool(2),tool(3),null,tool(7),tool(14),tool(4)],
  View:()=>[...views.map((_,i)=>view(i)),null,...slices(),section(2,'Shot gather'),section(3,'All traces'),null,...modes()],
  QC:()=>[entry('Signal diagnostics…',signalReview,'',D.preview),tool(8),entry('Result QC…',resultPanel,'',!resultMethods.has(backup)),entry('Sample gate and planned grid…',()=>{qc();reviewGate();$('gateA').focus()},'',D.preview),
   grid(),entry('SPS geometry review…',spsReview,'',D.preview),entry('Offset and azimuth…',()=>sectorPanel(),'',D.preview||headerMode(D)!=='Acquisition'),
   entry('Shot gather QC…',()=>shotReview(),'',D.preview||headerMode(D)!=='Acquisition'),tool(11),tool(0),null,entry('Signal QC table',()=>{switchTab(3);$('columnGroup').selectedIndex=3;table()})],
  Process:()=>[entry('CMP velocity and stack…',cmpPanel),tool(9),tool(10),tool(12),null,...[16,17,19,18].map(id=>entry(attributeNames[id]+'…',()=>processPanel(true,id),'',D.preview||id===18&&!volume)),null,...[['Moveout',gatherPanel],['Two-point velocity',velocityPanel]].map(([s,f])=>entry(s,()=>{sectionType=2;switchTab(1);f()},'',!shots.length||D.preview))],
  Interpret:()=>[tool(5),entry('Fault sticks…',faultPanel,'',!volume),entry('Synthetic well tie…',tiePanel),tool(15),tool(4)],
  Window:()=>[entry('Saved survey views…',viewManager),entry("Desktop layouts…",desktopProfiles,"Ctrl+Shift+,"),null,entry(document.body.classList.contains('focusDisplay')?'Show survey explorer':'Hide survey explorer',toggle,'F9',narrow.matches),
   entry(inspect.getAttribute('aria-expanded')==='true'?'Hide display properties':'Show display properties',showProperties,'F8',!separate()),
   entry('Reset pane layout',defaults),null,tool(6),entry('Theme…',themePanel),entry('Workstation setup…',interfacePanel,'Ctrl+,')]
 }
 function findCommand(){
  const commands=[]
  for(const [group,list] of Object.entries(groups)){
   for(const item of list())if(item)commands.push({group,...item})
  }
  panel('Find command','<input type=search id=commandText aria-label="Search menus" placeholder="Search menus and commands"><div id=commandList></div>')
  const box=$('commandText'),list=$('commandList')
  function draw(){
   list.replaceChildren()
   const words=box.value.toLowerCase().trim().split(/\s+/)
   for(const item of commands){
    const label=item.group+' '+item.label
    if(!words.every(word=>label.toLowerCase().includes(word)))continue
    const button=document.createElement('button'),group=document.createElement('span')
    group.textContent=item.group
    button.append(group,item.label);button.disabled=item.disabled
    button.onclick=()=>{closeLab();item.run()}
    list.append(button)
   }
   if(!list.children.length)list.textContent='No matching commands'
  }
  box.oninput=draw
  box.onkeydown=e=>{
   if(e.key==='Enter'||e.key==='ArrowDown'){
    e.preventDefault()
    const first=list.querySelector('button:enabled')
    if(e.key==='Enter')first?.click()
    else first?.focus()
   }
  }
  draw();box.focus()
 }
 $('findCommand').onclick=findCommand
 let owner=null
 function close(focus=false){
  const prev=owner
  if(!prev)return
  if(owner===stage)$('read').textContent=''
  $('cursorMark').hidden=true
  stage.querySelector('tr.targetRow')?.classList.remove('targetRow')
  popup.hidden=true;popup.replaceChildren();owner=null
  if(prev.hasAttribute('aria-haspopup'))prev.setAttribute('aria-expanded','false')
  if(focus)prev.focus({preventScroll:true})
 }
 function show(anchor,items,x,y,caption=''){
  close();owner=anchor
  if(owner.hasAttribute('aria-haspopup'))owner.setAttribute('aria-expanded','true')
  popup.setAttribute('aria-label',anchor.closest('#menus')?anchor.textContent:anchor===more?'More commands':'Display commands')
  if(caption){const h=document.createElement('strong');h.textContent=caption;popup.append(h)}
  for(const item of items){
   if(!item){popup.append(document.createElement('hr'));continue}
   const b=document.createElement('button')
   b.setAttribute('role','menuitem');b.disabled=!!item.disabled;b.textContent=item.label
   if(item.glyph)b.prepend(item.glyph.cloneNode(true))
   if(item.hint){const k=document.createElement('kbd');k.textContent=item.hint;b.append(k)}
   b.onclick=()=>{close(true);item.run()}
   popup.append(b)
  }
  popup.hidden=false
  popup.style.left=Math.max(3,Math.min(x,innerWidth-popup.offsetWidth-4))+'px'
  popup.style.top=Math.max(3,Math.min(y,innerHeight-popup.offsetHeight-4))+'px'
  popup.scrollTop=0;popup.querySelector('button:enabled')?.focus({preventScroll:true})
 }
 // Fit complete commands, including group separators, to the current font and pane.
 const bench=$('bench'),strip=bench.querySelector('.grid')
 const more=document.createElement('button')
 more.id='moreTools'
 more.setAttribute('aria-label','More commands')
 more.setAttribute('aria-haspopup','menu')
 more.setAttribute('aria-expanded','false')
 more.title='More commands'
 more.innerHTML='<svg class="glyph" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="16" cy="10" r="1.6"/></svg><span>More</span>'
 more.hidden=true
 bench.append(more)
 // Defer overlays and editing first. Keep scan, processing, attributes and QC longest.
 const removeOrder=[12,14,15,6,4,5,11,2,3,1,13,7,0,9,10,8]
 function fitCommands(){
  const vertical=rail()&&!narrow.matches
  const style=getComputedStyle(bench)
  const available=vertical?bench.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom):
   bench.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
  if(available<=0)return
  const focused=document.activeElement
  for(const b of tools)b.hidden=false
  more.hidden=false
  const gap=parseFloat(getComputedStyle(strip).gap)||0
  function size(b){
   const box=b.getBoundingClientRect(),css=getComputedStyle(b)
   return vertical?box.height+parseFloat(css.marginTop)+parseFloat(css.marginBottom):
    box.width+parseFloat(css.marginLeft)+parseFloat(css.marginRight)
  }
  const sizes=tools.map(size)
  let used=sizes.reduce((sum,v)=>sum+v,0)+gap*(tools.length-1)
  more.hidden=used<=available
  if(!more.hidden){
   const limit=available-size(more)-2
   for(const i of removeOrder){
    if(used<=limit)break
    tools[i].hidden=true
    used-=sizes[i]+gap
   }
  }
  if(tools.includes(focused)&&focused.hidden)more.focus({preventScroll:true})
  if(focused===more&&more.hidden)tools[0].focus({preventScroll:true})
 }
 more.onclick=()=>{
  if(owner===more)return close(true)
  const items=[]
  let group='',last=''
  tools.forEach((b,i)=>{
   if(b.dataset.group)group=b.dataset.group
   if(!b.hidden)return
   if(last&&last!==group)items.push(null)
   items.push({...tool(i),glyph:b.querySelector('.glyph')});last=group
  })
  const r=more.getBoundingClientRect()
  show(more,items,rail()&&!narrow.matches?r.right:r.left,rail()&&!narrow.matches?r.top:r.bottom,'More commands')
 }
 more.onkeydown=e=>{
  if(e.key==='ArrowDown'){e.preventDefault();more.click()}
 }
 new ResizeObserver(fitCommands).observe(bench)
 const refresh=new MutationObserver(fitCommands)
 refresh.observe(document.body,{attributes:true,attributeFilter:['style','class','data-layout']})
 refresh.observe($('projectCount'),{childList:true,characterData:true,subtree:true})
 document.fonts.ready.then(fitCommands)
 fitCommands()
 function openMenu(el){
  el.scrollIntoView({block:'nearest',inline:'nearest'})
  const r=el.getBoundingClientRect()
  show(el,groups[el.textContent](),r.left,r.bottom)
 }
 for(const label of Object.keys(groups)){
  const b=document.createElement('button')
  b.textContent=label;b.setAttribute('role','menuitem');b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
  b.onclick=()=>owner===b?close(true):openMenu(b)
  b.onpointerenter=e=>{if(e.pointerType==='mouse'&&owner?.parentNode===menus&&owner!==b)openMenu(b)}
  menus.append(b)
 }
 function context(x,y,target){
  let hit,caption=''
  if(target===cv&&probe&&![2,3].includes(tab)){
   const r=cv.getBoundingClientRect(),u=x-r.left,v=y-r.top
   hit=probe(u,v,'inspect');caption=probe(u,v)||''
  }
  const row=target?.closest('tr[data-trace]')
  if(row)hit={j:+row.dataset.trace}
  const list=[],valid=hit&&Number.isInteger(hit.j)&&hit.j>=0&&hit.j<D.count
  if(valid){
   const {j,z}=hit
   if(!caption)caption='Source trace '+sourceId(j)
   function locate(){linkTrace(j);if(z!=null)Z=z}
   list.push(entry('Open trace plot',()=>{locate();switchTab(5)}))
   if(!D.shape)list.push(entry('Inspect trace header',()=>{locate();switchTab(2);$('tools').firstChild.selectedIndex=2;headers(2)}))
   if(volume)list.push(entry('Show in linked sections',()=>{locate();$('mode').selectedIndex=2;switchTab(0)}))
   list.push(entry('Trace spectrum…',()=>{locate();switchTab(5);spectrum()},'',D.preview||timingIssue||D.variable))
   list.push(null)
  }
  if(tab===0||tab===1)list.push(entry('RMS AGC…',()=>processPanel(true,16),'',D.preview),entry('Generate attributes…',()=>processPanel(true),'',D.preview),null)
  if(tab===0)list.push(...modes(),null)
  if(tab===1)list.push(entry('Toggle wiggle traces',()=>toggleWiggle(),'W',sectionType===4),tool(5),null)
  if(tab===4)list.push(grid(),tool(7),tool(3),null)
  if(tab===5)list.push(view(1),null)
  if(tab===2||tab===3)list.push(tool(7),tool(14),entry('Export headers CSV',csv),view(tab===2?3:2))
  else list.push(...display())
  list.push(null,tool(8))
  show(stage,list,x+12,y+8,caption)
  $('read').textContent=caption
  if(row)row.classList.add('targetRow')
  else if(valid){
   const r=stage.getBoundingClientRect(),mark=$('cursorMark')
   mark.style.left=(x-r.left)+'px';mark.style.top=(y-r.top)+'px';mark.hidden=false
   const bounds=popup.getBoundingClientRect()
   if(bounds.left<=x+6&&x>bounds.width+15)popup.style.left=(x-bounds.width-12)+'px'
  }
 }
 stage.oncontextmenu=e=>{
  if(e.target.closest('input,select,textarea')||!D)return
  e.preventDefault();context(e.clientX,e.clientY,e.target)
 }
 function displayMenu(){
  const r=stage.getBoundingClientRect()
  context(r.right-250,r.top+4)
 }
 $('moreDisplay').onclick=displayMenu
 document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&!menus.contains(e.target)&&!more.contains(e.target))close()},true)
 stage.addEventListener('wheel',()=>close(),{capture:true,passive:true})
 window.addEventListener('resize',()=>close())
 window.addEventListener('blur',()=>close())
 document.addEventListener('keydown',e=>{
  if(lab.open||$('dlg').open||!D)return
  const key=e.key
  const stop=()=>{e.preventDefault();e.stopImmediatePropagation()}
  if(owner||menus.contains(e.target)){
   const horizontal=key==='ArrowLeft'||key==='ArrowRight'
   const top=owner||e.target
   if(horizontal&&top.parentNode===menus){
    stop()
    const els=[...menus.children],next=els[(els.indexOf(top)+(key==='ArrowLeft'?-1:1)+els.length)%els.length]
    if(owner)openMenu(next);else next.focus()
    return
   }
   if(!owner&&['ArrowDown','ArrowUp'].includes(key)){stop();openMenu(top);return}
   if(owner){
    if(key==='Escape'||key==='Tab'){stop();close(true);return}
    if(['ArrowDown','ArrowUp','Home','End'].includes(key)){
     stop()
     const els=[...popup.querySelectorAll('button:enabled')],n=els.length
     els[key==='Home'?0:key==='End'?n-1:(els.indexOf(document.activeElement)+(key==='ArrowDown'?1:-1)+n)%n]?.focus()
     return
    }
    e.stopImmediatePropagation();return
   }
  }
  if(e.target===right&&['ArrowLeft','ArrowRight','Home'].includes(key)){
   stop();properties(key==='Home'?252:+right.getAttribute('aria-valuenow')+(key==='ArrowLeft'?12:-12),false);saveProperties();return
  }
  if(e.target===split&&['ArrowLeft','ArrowRight','Home'].includes(key)){
   stop();width(key==='Home'?264:parseInt(split.getAttribute('aria-valuenow'))+(key==='ArrowLeft'?-12:12));storeDock();return
  }
  if(key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey)){stop();findCommand();return}
  if(e.code==="Comma"&&e.shiftKey&&(e.ctrlKey||e.metaKey)){stop();desktopProfiles();return}
  if(key===','&&(e.ctrlKey||e.metaKey)){stop();interfacePanel();return}
  if(key==='F10'&&!e.shiftKey){stop();menus.firstChild.focus();return}
  if(e.target.matches('input,textarea,select'))return
  if(key==='F6'&&isReview()){stop();reviewLayout((review.layout+(e.shiftKey?3:1))%4);stage.focus();return}
  if(key==='F8'&&separate()){stop();showProperties();stage.focus({preventScroll:true})}
  if(key==='F9'&&!narrow.matches){stop();toggle();stage.focus({preventScroll:true})}
  if((key==='F10'&&e.shiftKey)||key==='ContextMenu'){stop();displayMenu()}
  if(key.toLowerCase()==='o'&&(e.ctrlKey||e.metaKey)){stop();$('file').click()}
 },true)
 return function(){
  close()
  refreshShelf()
  $('captionFile').textContent=$('docName').textContent=D.name
  if(!D.preview)say(isReview()?reviewHint:[$('mode').selectedIndex===2?'Linked sections · Click to position':'3D grid · Drag to orbit · Shift-drag to pan','Section · Drag to pan · Scroll to zoom','Headers · Select text to copy','Trace table · Click a row to inspect','Map · Click a point to inspect','Trace plot · Click to set sample'][tab]+' · Right-click for commands')
  Array.from($('tabs').children).forEach((b,i)=>{
   if(!b.querySelector('svg'))b.insertAdjacentHTML('afterbegin',icon(views[i]))
   b.setAttribute('aria-current',String(i===tab))
  })
  const tree=$('tree')
  tree.replaceChildren()
  function node(id,item,selected){
   const b=document.createElement('button')
   b.innerHTML=icon(id);b.append(item.label);b.disabled=!!item.disabled;b.onclick=item.run
   b.setAttribute('aria-current',String(selected));tree.append(b)
  }
  if(volume){
   node('cube',view(0),tab===0)
   slices().forEach((item,i)=>node('section',item,tab===1&&sectionType===[0,1,4][i]))
  }else node('section',section(3,'All traces'),tab===1&&sectionType===3)
  if(shots.length)node('trace',section(2,'Shot gather'),tab===1&&sectionType===2)
  node('map',entry('Survey map',()=>switchTab(4)),tab===4)
  node('table',entry('Trace headers',()=>switchTab(3)),tab===3)
 }
})()
