// Seis3D display settings. Preferences never include survey data.
'use strict'
const themes=[
 // name, canvas, panel, controls, text, muted text, accent, light
 ['Midnight','#0d1520','#131c27','#1b2938','#e5ecf5','#a3b6cd','#52e2cc'],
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
 const [name,bg,panel,control,ink,muted,accent,light]=theme
 halo=mix(bg,ink,light?.12:.09);gridInk=mix(bg,ink,.38)
 const vars={bg,panel,control,ink,mut:muted,a:accent,line:mix(panel,ink,i===7?.65:.2),edge:mix(control,ink,.26),tint:mix(panel,accent,.12),hover:mix(panel,accent,.21),on:light?'#ffffff':'#06121d',warning:light?'#8d3b04':'#ffd392'}
 for(const [key,value] of Object.entries(vars))document.body.style.setProperty('--'+key,value)
 document.body.style.colorScheme=light?'light':'dark'
 $('themeToggle').title='Theme · '+name
 if(save){rememberAppearance();paint()}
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
 if(vertical&&style&&$('wigControls').hidden)document.querySelector('aside').scrollTop=0
 $('wigControls').hidden=!(vertical&&style)
 $('quickWig').setAttribute('aria-pressed',String(!!(vertical&&style)))
 $('quickWig').hidden=![0,1,5].includes(tab)
 if($('renderStyle'))$('renderStyle').selectedIndex=style
 if(!vertical)$('wigNote').textContent=''
 if(vertical&&style){
  for(let [id,v] of [['swing',wiggleGain],['spacing',wiggleSpace],['stroke',strokeSize],['strength',Math.round(fillOpacity*100)]]){
   if(id==='swing'){$(id).min=.01;$(id).step=.01;$(id).max=Math.max(4,v)}
   if(id==='spacing')$(id).max=Math.max(60,v)
   $(id).value=v;$(id+'Out').textContent=v+({swing:'×',spacing:' px',stroke:' px',strength:'%'})[id]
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
function drawWiggles(a,b,w,h,m,n,get){
 const overlay=style===2||style===6,classic=style===7
 const step=Math.max(1,Math.ceil(m*wiggleSpace/w)),pitch=step*w/m,dy=h/n
 // Reserve half the displayed trace spacing for each polarity.
 const separate=style>=3&&!allowOverlap
 const swing=separate ? .46 : .78
 if(fitPending&&style>=3){
  fillBoost=fitLobes(m,n,get,step)
  fitPending=false
 }
 const scale=($('flip').checked?-1:1)*pitch*swing*wiggleGain*fillBoost/limit
 // Once several samples share a pixel, preserve each sign independently.
 const pixels=c.getTransform().d
 const filled=style>=3&&fillOpacity>0
 const dense=filled&&dy*pixels<1
 const first=Math.max(0,Math.floor(-b/dy)-1),last=Math.min(n-1,Math.ceil((L-b)/dy)+1)
 const ink=classic?'#101010':overlay?'#111823':theme[4]
 const colors=fillColor==='theme'?[theme[6],theme[7]?'#b22449':'#ff8977']:fillColor==='mono'?[ink,ink]:fillColor==='redblue'?['#db392f','#286ad5']:[ramps[$('palette').selectedIndex].at(-1),ramps[$('palette').selectedIndex][0]]
 // Palette endpoints can disappear against the section background.
 if(fillColor==='auto'){
  const pair=theme[7]||overlay?['#c32537','#1456be']:['#ff7869','#5cbaff']
  colors[0]=pair[0];colors[1]=pair[1]
 }
 if(classic)colors[0]=ink
 const fillPos=style>=3&&style!==4,fillNeg=[4,5,6].includes(style)
 c.save();c.beginPath();c.rect(a,b,w,h);c.clip()
 if(classic){c.fillStyle='#fff';c.fillRect(a,b,w,h)}
 c.lineJoin='round';c.lineCap='round'
 for(let x=0;x<m;x+=step){
  const cx=a+(x+.5)*w/m
  if(cx<-pitch*wiggleGain*2||cx>W+pitch*wiggleGain*2)continue
  if(separate){
   c.save();c.beginPath();c.rect(cx-pitch/2,b,pitch,h);c.clip()
  }
  if(baseLines){c.globalAlpha=.24;c.lineWidth=.75;line([cx,b],[cx,b+h],ink);c.globalAlpha=1}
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
   c.globalAlpha=filled?Math.min(1,dy/strokeSize):1
   if(overlay&&!dense){c.strokeStyle='#ffffff99';c.lineWidth=strokeSize+1.1;c.stroke(curve)}
   c.strokeStyle=ink;c.lineWidth=strokeSize;c.stroke(curve)
   c.globalAlpha=1
  }
  // Paint the area last so a thick line cannot erase a narrow lobe.
  if(!filled||fillOutline)outline()
  if(filled){
   c.globalAlpha=fillOpacity
   if(fillPos){c.fillStyle=colors[0];c.fill(pos)}
   if(fillNeg){c.fillStyle=colors[1];c.fill(neg)}
   c.globalAlpha=1
  }
  if(separate)c.restore()
 }
 c.restore()
 const spacing=step>1?'Every '+step+' traces':'All traces drawn'
 const info=dense?' · Peak fill per pixel · zoom vertically for detail':style>=3&&!fillOpacity?' · Fill opacity is 0%':''
 $('wigNote').textContent=spacing+info+(fillBoost>1?' · Display fit ×'+Number(fillBoost.toPrecision(3)):'')
}
function loadAppearance(){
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
 $('wigControls').oninput=e=>{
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
