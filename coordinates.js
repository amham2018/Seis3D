'use strict'
// Local annotation registration for planned-grid polygons.
function boundaryControls(){
 return `<p>Use boundary for the perimeter and exclude1, exclude2, … for holes. Edges belong to their rings. Omit the perimeter to use the grid rectangle.</p>
 <label>Vertex coordinates <select id="vertexMode">
 <option value="grid">Inline / crossline</option>
 <option value="xy">Survey X / Y · native units</option>
 <option value="geo">WGS84 longitude / latitude</option>
 <option value="utm">WGS84 UTM easting / northing</option></select></label>
 <div id="registration" hidden>
 <p>Use the same coordinate system as the survey for native XY. For WGS84 conversion the survey must use UTM metres. EPSG 32601–32660 north, 32701–32760 south.</p>
 <div class=row><label id="sourceZone">Boundary EPSG <input id="vertexCode" inputmode="numeric" placeholder="32631"></label>
 <label id="targetZone">Survey EPSG <input id="surveyCode" inputmode="numeric" placeholder="32631"></label></div>
 <label><input type="checkbox" id="confirmGrid"> I verified the survey CRS, axis order and units</label>
 <p>Preview the converted grid before scanning. Edges connect the converted vertices directly.</p></div>
 <p id="vertexHelp"></p>`
}
function setupBoundaryControls(){
 const mode=$('vertexMode')
 const update=()=>{
  const kind=mode.value
  $('registration').hidden=kind==='grid'
  $('sourceZone').hidden=kind!=='utm'
  $('targetZone').hidden=kind==='xy'
  $('confirmGrid').checked=false
  const header=kind==='grid'?'ring,inline,crossline':kind==='geo'?'ring,longitude,latitude':'ring,x,y'
  $('vertexHelp').textContent='CSV columns · '+header
  $('boundaryText').placeholder=header+'\n'+(kind==='grid'?'boundary,100,900\nboundary,200,900\nboundary,150,1100':'One vertex per row in perimeter order')
 }
 mode.onchange=update
 for(const id of ['vertexCode','surveyCode'])$(id).oninput=()=>{$('confirmGrid').checked=false}
 update()
}

function surveyRegistration(projected){
 let origin,di,dx,anchor,details
 if(D.format==='ZGY'){
  const xy=worldTransform(D),meta=JSON.parse(D.text)
  if(!xy)throw Error('The ZGY control points do not define a consistent grid.')
  if(meta.horizontalDimension===2)throw Error('Angular ZGY survey axes cannot be used as projected XY.')
  if(projected&&(meta.horizontalDimension!==1||meta.horizontalToSI!==1))throw Error('WGS84 conversion needs ZGY horizontal length units in metres.')
  anchor=meta.origin.slice(0,2)
  origin=xy(...anchor)
  di=xy(anchor[0]+1,anchor[1]).map((v,k)=>v-origin[k])
  dx=xy(anchor[0],anchor[1]+1).map((v,k)=>v-origin[k])
  details='ZGY control points · four-point consistency check'
 }else{
  if(!D.bin||D.su||D.rev<1||D.count<4)throw Error('Use SEG-Y revision 1 or later with scaled CDP XY, or a ZGY grid with control points.')
  if(projected&&new DataView(D.bin).getUint16(54,D.little)!==1)throw Error('WGS84 conversion requires a SEG-Y measurement system of metres.')
  // Centre the two predictors before fitting an affine model to every loaded CDP.
  let il=0,xl=0,x=0,y=0
  for(let j=0;j<D.count;j++){
   if(raw(j,89,2)!==1||(!val(j,18)&&!val(j,19)))throw Error('Missing CDP XY or non-linear coordinate units at source trace '+sourceId(j))
   il+=val(j,20);xl+=val(j,21);x+=val(j,18);y+=val(j,19)
  }
  anchor=[il/D.count,xl/D.count];origin=[x/D.count,y/D.count]
  let aa=0,bb=0,ab=0,ax=0,ay=0,bx=0,by=0
  for(let j=0;j<D.count;j++){
   const a=val(j,20)-anchor[0],b=val(j,21)-anchor[1],u=val(j,18)-origin[0],v=val(j,19)-origin[1]
   aa+=a*a;bb+=b*b;ab+=a*b;ax+=a*u;ay+=a*v;bx+=b*u;by+=b*v
  }
  const det=aa*bb-ab*ab
  if(!(det>1e-10*aa*bb))throw Error('Load non-collinear CDPs spanning at least two inlines and crosslines.')
  di=[(bb*ax-ab*bx)/det,(bb*ay-ab*by)/det]
  dx=[(aa*bx-ab*ax)/det,(aa*by-ab*ay)/det]
  details='SEG-Y CDP XY · '+D.count+' loaded traces · bytes 181 / 185, scalar 71'
 }
 const det=di[0]*dx[1]-di[1]*dx[0]
 if(!(Math.abs(det)>1e-6*Math.hypot(...di)*Math.hypot(...dx)))throw Error('Degenerate XY grid. Verify coordinate and bin headers.')
 const inverse=([x,y])=>{
  x-=origin[0];y-=origin[1]
  return [anchor[0]+(x*dx[1]-y*dx[0])/det,anchor[1]+(di[0]*y-di[1]*x)/det]
 }
 if(D.bin){
  let worst=0
  for(let j=0;j<D.count;j++){
   const [i,k]=inverse([val(j,18),val(j,19)])
   worst=Math.max(worst,Math.hypot(i-val(j,20),k-val(j,21)))
  }
  if(!(worst<=0.1))throw Error('CDP fit exceeds 0.1 annotation units. Review the mapping and coordinate scalars.')
  details+=' · maximum residual '+worst.toPrecision(4)+' annotation units'
  if(isWindow()||D.region)details+=' · registration extrapolated from loaded area'
 }
 return {inverse,details}
}
function utmDefinition(value){
 const code=value.trim()
 if(!/^32[67](0[1-9]|[1-5][0-9]|60)$/.test(code))throw Error('Use a WGS84 UTM EPSG code from 32601–32660 or 32701–32760.')
 return '+proj=utm +zone='+Number(code.slice(-2))+(code.startsWith('327')?' +south':'')+' +datum=WGS84 +units=m +no_defs'
}
function registerBoundary(text){
 const mode=$('vertexMode')?.value||'grid'
 const rings=parseBoundary(text,mode)
 if(mode==='grid')return {rings}
 if(!$('confirmGrid').checked)throw Error('Confirm the coordinate systems, units and axis order before converting.')
 const {inverse,details}=surveyRegistration(mode!=='xy')
 let project=p=>p,source='Native survey XY',target='native survey units'
 if(mode!=='xy'){
  if(typeof proj4!=='function')throw Error('Projection library unavailable. Reload the viewer.')
  const dest=utmDefinition($('surveyCode').value)
  const from=mode==='geo'?'EPSG:4326':utmDefinition($('vertexCode').value)
  source=mode==='geo'?'EPSG:4326 longitude / latitude':'EPSG:'+$('vertexCode').value.trim()
  target='EPSG:'+$('surveyCode').value.trim()
  const converter=proj4(from,dest)
  project=([x,y])=>{
   if(mode==='geo'&&(Math.abs(x)>180||y< -80||y>84))throw Error('Check longitude, latitude and UTM coverage limits.')
   if(mode==='utm'&&(x<100000||x>900000||y<0||y>10000000))throw Error('Check the input UTM easting and northing.')
   const result=converter.forward([x,y])
   if(!result.every(Number.isFinite)||result[0]<100000||result[0]>900000||result[1]<0||result[1]>10000000)throw Error('Vertex outside the target UTM zone range. Check the EPSG codes.')
   return result
  }
 }
 const mapped=new Map()
 for(const [name,points] of rings){
  const pairs=points.map(p=>inverse(project(p)).map(v=>Math.abs(v-Math.round(v))<1e-7?Math.round(v):v))
  if(pairs.some(pair=>pair.some(v=>!Number.isFinite(v)||Math.abs(v)>1e10)))throw Error('Invalid projected vertex.')
  mapped.set(name,pairs)
 }
 return {rings:mapped,original:rings,registration:source+' → '+target+' → inline / crossline · '+details}
}
