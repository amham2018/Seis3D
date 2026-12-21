// Dedicated local reader worker. No survey content leaves the browser.
'use strict'
function check(ok,message){if(!ok)throw Error(message)}
const product=a=>a.reduce((a,b)=>a*b,1)
const sequence=(n,start,step)=>Array.from({length:n},(_,i)=>start+i*step)
const capacity=n=>Math.min(300000,Math.floor(192000000/(4*n+260)))
const progress=(i,n)=>postMessage({progress:Math.floor(i*100/n)})
function dataset(file,format,shape){
 const n=shape.at(-1),count=product(shape.slice(0,-1))
 check(shape.every(k=>Number.isSafeInteger(k)&&k>0)&&count<=capacity(n),'Selection exceeds the decoded trace budget')
 return {name:file.name,format,shape,count,total:count,n,dt:0,fmt:'f4',text:'',little:true,offset:0,options:{},
  values:new Float32Array(count*n),headers:new Uint8Array()}
}
function area(dims,selected,labels){
 const [ny,nx,n]=dims,limit=capacity(n)
 check(dims.every(k=>Number.isSafeInteger(k)&&k>0)&&limit,'Invalid or oversized dimensions')
 if(!selected&&ny*nx>limit){
  postMessage({choose:{dims,labels,limit}})
  return null
 }
 const [y,x,h,w]=selected||[0,0,ny,nx]
 check([y,x,h,w].every(Number.isSafeInteger)&&y>=0&&x>=0&&h>0&&w>0&&h*w<=limit&&y+h<=ny&&x+w<=nx,'Choose a smaller region within the survey')
 return {y,x,h,w}
}
function markArea(d,r,dims){
 d.layout={...r,dims}
 if(r.h!==dims[0]||r.w!==dims[1])d.region='Rows '+(r.y+1)+'–'+(r.y+r.h)+' of '+dims[0]+', columns '+(r.x+1)+'–'+(r.x+r.w)+' of '+dims[1]
}
async function decoder(){
 const bytes=await (await fetch('zfp.wasm')).arrayBuffer()
 const {instance}=await WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:{
  random_get(p,n){crypto.getRandomValues(new Uint8Array(instance.exports.memory.buffer,p,n));return 0}
 }})
 const lib=instance.exports
 lib._initialize()
 return (data,brick)=>{
  new Uint8Array(lib.memory.buffer,lib.buffer(),data.byteLength).set(new Uint8Array(data))
  const p=lib.decode(data.byteLength,...brick)
  check(p,'Invalid or unsupported compressed ZGY brick')
  return new Float32Array(lib.memory.buffer,p,product(brick))
 }
}
async function zgy(file,selected){
 const head=new DataView(await file.slice(0,346).arrayBuffer())
 const u=p=>head.getUint32(p,true),f=p=>head.getFloat32(p,true),dbl=p=>head.getFloat64(p,true)
 const triple=(p,read)=>[0,4,8].map(i=>read(p+i))
 check(head.byteLength===346&&u(0)===0x00534256&&[2,3,4].includes(u(4)),'Expected VBS ZGY revision 2, 3 or 4')
 const brick=triple(9,u),dims=triple(103,u),origin=triple(79,f),step=triple(91,f)
 const type=head.getUint8(21),bytes=({0:1,2:2,6:4})[type],domain=head.getUint8(333),unit=dbl(334)
 check(bytes&&brick.every(v=>v>0&&v<=1024)&&product(brick)<=1048576,'Unsupported ZGY sample or brick size')
 check([...origin,...step].every(Number.isFinite),'Invalid ZGY axes')
 const count=dims.map((n,i)=>Math.ceil(n/brick[i]))
 let alpha=0,skip=0
 for(let a=count;;){
  alpha+=a[0]*a[1]
  if(Math.max(...a)<=1)break
  a=a.map(v=>Math.ceil(v/2));skip+=product(a)
 }
 const lookup=346+u(342)+2064+8*(alpha+skip),end=lookup+8*product(count)
 check(Number.isSafeInteger(end)&&end<=file.size,'Incomplete ZGY lookup tables')
 const r=area(dims,selected,['Inline','Crossline'].map((s,i)=>s+' · first '+origin[i]+' · step '+step[i]))
 if(!r)return
 const n=dims[2],d=dataset(file,'ZGY',[r.h,r.w,n])
 d.absentSamples=Array(d.count).fill(0)
 markArea(d,r,dims)
 const axes=[r.h,r.w].map((len,i)=>{
  if(!step[i]&&dims[i]>1){d.indexAxes=true;return sequence(len,i?r.x:r.y,1)}
  return sequence(len,origin[i]+step[i]*(i?r.x:r.y),step[i])
 })
 d.cropAxis={y:axes[0],x:axes[1]}
 if((domain===2||domain===3)&&unit>0&&step[2]>0){
  d.dt=step[2]*unit*1000;d.startMs=origin[2]*unit*1000
  check(Number.isFinite(d.dt)&&Number.isFinite(d.startMs),'Invalid ZGY time units')
 }
 if(domain===1&&unit>0&&step[2]!==0){
  d.depthOrigin=origin[2]*unit;d.depthStep=step[2]*unit
  check(Number.isFinite(d.depthStep)&&Number.isFinite(d.depthOrigin),'Invalid depth units')
 }
 const details={indexFallback:!!d.indexAxes,revision:u(4),dimensions:dims,origin,step,brick,storage:['Int8',,'Int16',,,,'Float32'][type],
  vertical:['Unknown','Depth','Two-way time','One-way time'][domain]||'Unknown',verticalToSI:unit,
  horizontalDimension:head.getUint8(324),horizontalToSI:dbl(325),controlPoints:sequence(4,0,1).map(i=>[f(228+i*4),f(244+i*4),dbl(260+i*8),dbl(292+i*8)])}
 const [bi,bj,bk]=brick,[ni,nj,nk]=count
 const firstI=Math.floor(r.y/bi),lastI=Math.ceil((r.y+r.h)/bi),firstJ=Math.floor(r.x/bj),lastJ=Math.ceil((r.x+r.w)/bj)
 const size=product(brick)*bytes,low=f(22),high=f(26),span=2**(8*bytes)
 check(type===6||(Number.isFinite(low)&&Number.isFinite(high)&&high>low),'Invalid ZGY integer coding range')
 const slope=type===6?1:(high-low)/(span-1),bias=type===6?0:low+slope*span/2
 const read=(view,p)=>type===6?view.getFloat32(p,true):type===2?view.getInt16(p,true):view.getInt8(p)
 let decode,missing=0,compressed=0,done=0
 const total=(lastI-firstI)*(lastJ-firstJ)*nk
 for(let k=0;k<nk;k++)for(let j=firstJ;j<lastJ;j++){
  const base=lookup+8*(firstI+ni*(j+nj*k))
  const lut=new DataView(await file.slice(base,base+8*(lastI-firstI)).arrayBuffer())
  for(let i=firstI;i<lastI;i++){
   const p=(i-firstI)*8,tag=lut.getUint8(p+7),entry=lut.getBigUint64(p,true)
   let data,constant
   if(entry===0n){missing++;constant=NaN}
   else if(entry===1n)constant=0
   else if(tag===128)constant=read(lut,p)
   else{
    const pos=Number(entry&0x00ffffffffffffffn)
    check((tag===0||tag===192)&&Number.isSafeInteger(pos)&&pos>=end&&pos<file.size,'Invalid ZGY brick offset or codec')
    if(tag===192){
     decode??=await decoder()
     data=decode(await file.slice(pos,pos+product(brick)*4).arrayBuffer(),brick);compressed++
    }else{
     check(pos+size<=file.size,'Truncated ZGY brick')
     const raw=await file.slice(pos,pos+size).arrayBuffer()
     data=type===6?new Float32Array(raw):type===2?new Int16Array(raw):new Int8Array(raw)
    }
   }
   const length=Math.min(bk,n-k*bk)
   for(let a=Math.max(i*bi,r.y);a<Math.min((i+1)*bi,r.y+r.h);a++)
    for(let b=Math.max(j*bj,r.x);b<Math.min((j+1)*bj,r.x+r.w);b++){
     const src=((a%bi)*bj+b%bj)*bk,dst=((a-r.y)*r.w+b-r.x)*n+k*bk
     if(entry===0n)d.absentSamples[(a-r.y)*r.w+b-r.x]+=length
     if(!data)d.values.fill(constant*slope+bias,dst,dst+length)
     else if(type===6)d.values.set(data.subarray(src,src+length),dst)
     else for(let z=0;z<length;z++)d.values[dst+z]=data[src+z]*slope+bias
    }
   if(++done%16===0)progress(done,total)
  }
 }
 d.missingBricks=missing
 d.text=JSON.stringify({...details,compressedBricksRead:compressed,missingBricksAsNaN:missing},null,2)
 return d
}

async function rsf(file,payload,selected){
 const prefix=new Uint8Array(await file.slice(0,1048576).arrayBuffer())
 const marker=prefix.findIndex((v,i)=>v===12&&prefix[i+1]===12&&prefix[i+2]===4)
 check(marker>=0||file.size<=1048576,'RSF text header exceeds 1 MiB')
 const text=new TextDecoder().decode(marker<0?prefix:prefix.subarray(0,marker))
 const fields=Object.create(null)
 for(const m of text.replace(/#.*$/gm,'').matchAll(/(?:^|\s)(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g))fields[m[1]]=m[2]??m[3]??m[4]
 const dims=[Number(fields.n3??1),Number(fields.n2),Number(fields.n1)]
 check(!Object.keys(fields).some(k=>/^n\d+$/.test(k)&&+k.slice(1)>3&&+fields[k]!==1),'Only 2D and 3D RSF supported')
 check(['native_float','xdr_float'].includes(fields.data_format)&&Number(fields.esize??4)===4,'RSF requires native_float or xdr_float')
 const start=marker<0?0:marker+3
 if(start)payload=file
 else{
  const name=fields.in?.split(/[\\/]/).pop()
  check(name&&name!=='stdin','Expected a detached RSF payload name or inline samples')
  if(!payload){postMessage({need:name});return}
  check(payload.name===name,'Select the RSF companion file '+name)
 }
 check(Number.isSafeInteger(product(dims))&&payload.size===start+4*product(dims),'RSF dimensions do not match payload length')
 const r=area(dims,selected,['Axis 3','Axis 2'])
 if(!r)return
 const n=dims[2],d=dataset(file,'RSF',fields.n3?[r.h,r.w,n]:[r.w,n])
 markArea(d,r,dims)
 d.text=text
 if(fields.n3)d.cropAxis={y:sequence(r.h,r.y,1),x:sequence(r.w,r.x,1)}
 else d.columnOrigin=r.x
 const factor=({s:1000,ms:1,us:.001})[fields.unit1?.toLowerCase()]
 if(factor&&Number(fields.d1)>0){
  d.dt=Number(fields.d1)*factor;d.startMs=Number(fields.o1??0)*factor
  check(Number.isFinite(d.dt)&&Number.isFinite(d.startMs),'Invalid RSF time axis')
 }
 if(['m','ft'].includes(fields.unit1)&&Number(fields.d1)){
  const metres=fields.unit1==='ft' ? 0.3048 : 1
  d.depthStep=Number(fields.d1)*metres;d.depthOrigin=Number(fields.o1??0)*metres
  check(Number.isFinite(d.depthStep)&&Number.isFinite(d.depthOrigin),'Invalid RSF depth axis')
 }
 const block=Math.max(1,Math.floor(2097152/(r.w*n)))
 for(let i=0;i<r.h;){
  const rows=r.w===dims[1]?Math.min(block,r.h-i):1
  const pos=start+((r.y+i)*dims[1]+r.x)*n*4
  const buf=await payload.slice(pos,pos+rows*r.w*n*4).arrayBuffer()
  const target=i*r.w*n
  if(fields.data_format==='native_float')d.values.set(new Float32Array(buf),target)
  else{
   const view=new DataView(buf)
   for(let j=0;j<buf.byteLength/4;j++)d.values[target+j]=view.getFloat32(j*4)
  }
  i+=rows;progress(i,r.h)
 }
 return d
}

async function parquet(file,selected){
 importScripts('parquet.js')
 const {parquetReadObjects,parquetMetadataAsync,parquetSchema,compressors}=Parquet
 const source={byteLength:file.size,slice:(a,b)=>file.slice(a,b).arrayBuffer()}
 const metadata=await parquetMetadataAsync(source)
 const names=parquetSchema(metadata).children.map(c=>c.element.name)
 const cols=['samples','ns','inline','crossline','dt_us','delay_ms'].filter(k=>names.includes(k))
 check(cols.includes('samples'),'Expected a samples list column')
 const rows=Number(metadata.num_rows)
 check(Number.isSafeInteger(rows)&&rows>0,'Invalid Parquet row count')
 const read=(a,b)=>parquetReadObjects({file:source,metadata,compressors,columns:cols,rowStart:a,rowEnd:b})
 const n=(await read(0,1))[0]?.samples?.length
 check(Number.isSafeInteger(n)&&n>0,'Expected a nonempty list of samples in each row')
 const r=area([1,rows,n],selected,['Table','Trace row'])
 if(!r)return
 const d=dataset(file,'Parquet',[r.w,n])
 markArea(d,r,[1,rows,n]);d.columnOrigin=r.x
 const keyed=cols.includes('inline')&&cols.includes('crossline')
 if(keyed)d.bins=[]
 const batch=Math.max(1,Math.min(8192,Math.floor(1048576/n)))
 let loaded=0
 while(loaded<r.w){
  const start=r.x+loaded,end=Math.min(start+batch,r.x+r.w)
  const chunk=await read(start,end)
  check(chunk.length===end-start,'Incomplete Parquet row group')
  for(const row of chunk){
   const a=row.samples
   check((Array.isArray(a)||ArrayBuffer.isView(a))&&a.length===n&&(!cols.includes('ns')||Number(row.ns)===n&&row.ns!=null),'Invalid or variable trace length at row '+(r.x+loaded+1))
   for(let j=0;j<n;j++){
    const v=a[j]
    check(typeof v==='number'||typeof v==='bigint','Expected numeric samples without nulls')
    d.values[loaded*n+j]=Number(v)
    check(!Number.isFinite(Number(v))||Number.isFinite(d.values[loaded*n+j]),'Amplitude exceeds float32 range')
   }
   if(keyed){
    const pair=[row.inline,row.crossline]
    check(pair.every(v=>v!=null&&['number','bigint'].includes(typeof v)&&Number.isSafeInteger(Number(v))),'Invalid inline or crossline')
    d.bins.push(pair.map(Number))
   }
   const dt=cols.includes('dt_us')?Number(row.dt_us)/1000:0
   const delay=cols.includes('delay_ms')?Number(row.delay_ms):0
   check(Number.isFinite(dt)&&Number.isFinite(delay)&&(!cols.includes('dt_us')||dt>0)&&(!cols.includes('delay_ms')||row.delay_ms!=null),'Invalid timing fields')
   if(!loaded){d.dt=dt;d.startMs=delay}
   check(dt===d.dt&&delay===d.startMs,'Mixed Parquet timing. Check dt_us and delay_ms.')
   loaded++
  }
  progress(loaded,r.w)
 }
 d.text=JSON.stringify({columns:names,read:cols,rows,firstRow:r.x+1,loaded},null,2)
 return d
}
onmessage=async({data:{file,payload,selected}})=>{
 try{
  const d=await (/\.zgy$/i.test(file.name)?zgy(file,selected):/\.rsf$/i.test(file.name)?rsf(file,payload,selected):parquet(file,selected))
  if(d)postMessage(d,[d.values.buffer])
 }catch(e){postMessage({error:e.message||String(e)})}
}
