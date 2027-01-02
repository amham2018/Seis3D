// Offline import worker. Only the selected numeric array crosses into the UI.
'use strict'
importScripts('containers.js')
const limit=128*1024*1024,items=[]
function requireData(ok,reason){if(!ok)throw Error(reason)}
const product=shape=>shape.reduce((a,b)=>a*b,1)
function add(name,shape,read,axes=null){
 if(![2,3].includes(shape?.length)||!shape.every(v=>Number.isSafeInteger(v)&&v>0))return
 if(product(shape.slice(0,-1))>300000||product(shape)>16000000||items.length>=256)return
 items.push({name,shape,read,axes})
}
function uncompress(bytes,kind){
 const chunks=[],stream=new DecompressionStream(kind)
 let size=0
 return (async()=>{
  for await(const block of new Blob([bytes]).stream().pipeThrough(stream)){
   size+=block.length
   requireData(size<=limit,'Expanded data exceeds 128 MiB')
   chunks.push(block)
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
 })()
}
const text=b=>new TextDecoder().decode(b)
function unzip(bytes,accept){
 let total=0,count=0
 return pack.unzipSync(bytes,{filter:e=>{
  requireData(++count<=50000,'Too many ZIP members')
  if(!accept(e.name))return false
  total+=e.originalSize
  requireData(total<=limit,'Selected ZIP entries exceed 128 MiB')
  return true
 }})
}
async function hdf(bytes,mat,paths){
 self.h5core=new Uint8Array(await (await fetch('h5core.wasm')).arrayBuffer())
 importScripts('h5wasm.js')
 const {FS}=await h5wasm.ready
 FS.writeFile('/input',bytes)
 const file=new h5wasm.File('/input','r')
 let visited=0
 function visit(node,path,depth){
  requireData(++visited<4096&&depth<16,'HDF5 hierarchy exceeds browser limits')
  if(node instanceof h5wasm.Group){
   for(const name of node.keys())visit(node.get(name),path+'/'+name,depth+1)
  }else if(node instanceof h5wasm.Dataset&&(!paths||paths.includes(path))){
   if(!/^[<>=|]?[fiud][1248]?$/.test(node.dtype)||!node.shape) return
   const shape=node.shape.slice()
   if(mat)shape.reverse()
   add(path,shape,()=>mat?columnMajor(node.value,shape):node.value)
  }
 }
 visit(file,'',0)
}
function columnMajor(values,shape){
 const [a,b,c=1]=shape,out=new Float32Array(product(shape))
 requireData(values?.length===out.length,'Invalid MATLAB array')
 for(let i=0;i<a;i++)for(let j=0;j<b;j++)for(let k=0;k<c;k++)out[(i*b+j)*c+k]=values[i+a*(j+b*k)]
 return out
}
function numeric(bytes,code,count){
 const [type,width]=code.slice(1),little=code[0]!=='>'
 requireData(/^[<>|][fiu][1248]$/.test(code)&&bytes.length===count*width,'Invalid numeric data size')
 const getter='get'+({f:'Float',u:'Uint',i:'Int'})[type]+width*8
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 requireData(d[getter],'Unsupported numeric format')
 const result=new Float32Array(count)
 for(let i=0;i<count;i++)result[i]=d[getter](i*width,little)
 return result
}
async function matlab(bytes){
 const little=text(bytes.slice(126,128))==='IM'
 requireData(little||text(bytes.slice(126,128))==='MI','Expected a MATLAB level 5 file')
 function tags(data){
  const d=new DataView(data.buffer,data.byteOffset,data.byteLength)
  let pos=0
  return ()=>{
   if(pos===data.length)return
   const tag=d.getUint32(pos,little),small=tag>65535
   const kind=small?d.getUint16(pos,little):tag,len=small?d.getUint16(pos+2,little):d.getUint32(pos+4,little)
   const start=pos+(small?4:8)
   requireData(start+len<=data.length&&(!small||len<=4),'Truncated MAT element')
   pos+=small?8:8+(kind===15?len:Math.ceil(len/8)*8)
   return [kind,data.subarray(start,start+len)]
  }
 }
 const next=tags(bytes.subarray(128))
 let total=0
 for(let tag;tag=next();){
  if(tag[0]===15){
   const expanded=await uncompress(tag[1],'deflate')
   total+=expanded.length;requireData(total<=limit,'MAT expansion exceeds limit')
   tag=tags(expanded)()
  }
  if(tag[0]!==14)continue
  const field=tags(tag[1]),flags=field()[1],f=new DataView(flags.buffer,flags.byteOffset,flags.length).getUint32(0,little)
  if((f&255)<6||(f&255)>13||(f&0xa00))continue
  const dims=field()[1],shape=Array.from(numeric(dims,little?'<i4':'>i4',dims.length/4))
  const name=text(field()[1]),[kind,payload]=field(),type=({1:'i1',2:'u1',3:'i2',4:'u2',5:'i4',6:'u4',7:'f4',9:'f8'})[kind]
  if(type)add(name,shape,()=>columnMajor(numeric(payload,(little?'<':'>')+type,product(shape)),shape))
 }
}
function netcdf(bytes){
 const nc=new pack.NetCDFReader(bytes)
 for(const v of nc.variables){
  if(v.record||v.size>limit||!['short','int','float','double'].includes(v.type))continue
  const shape=v.dimensions.map(i=>nc.dimensions[i].size)
  if(v.size>product(shape)*8+3)continue
  const attr=k=>v.attributes.find(a=>a.name===k)?.value
  add(v.name,shape,()=>Float32Array.from(nc.getDataVariable(v.name).slice(0,product(shape)),x=>
   x===attr('_FillValue')||x===attr('missing_value')?NaN:x*(attr('scale_factor')??1)+(attr('add_offset')??0)))
 }
}
function zarr(bytes){
 const meta=unzip(bytes,k=>/(^|\/)\.zarray$/.test(k))
 for(const key of Object.keys(meta)){
  const m=JSON.parse(text(meta[key])),prefix=key.slice(0,-7)
  if(m.zarr_format!==2||m.order!=='C'||m.filters?.length)continue
  const {shape,chunks,dtype}=m
  add(prefix||'Root array',shape,async()=>{
   requireData(chunks.length===shape.length&&chunks.every(x=>Number.isSafeInteger(x)&&x>0)&&product(chunks)<=16000000,'Invalid chunk shape')
   const codec=m.compressor?.id
   requireData(!m.compressor||['gzip','zlib','blosc'].includes(codec),'Only uncompressed, Blosc, gzip and zlib chunks are supported')
   const entries=unzip(bytes,k=>k.startsWith(prefix)&&/^\d+([./]\d+)+$/.test(k.slice(prefix.length)))
   const dims=shape.map((v,i)=>Math.ceil(v/chunks[i]))
   requireData(product(dims)<=50000,'Too many chunks')
   const out=new Float32Array(product(shape))
   for(let index=0;index<product(dims);index++){
    let rem=index
    const start=dims.slice()
    for(let j=dims.length-1;j>=0;j--){start[j]=rem%dims[j];rem=Math.floor(rem/dims[j])}
    const part=entries[prefix+start.join(m.dimension_separator||'.')]
    requireData(part,'Missing Zarr chunk. Sparse stores require conversion.')
    let payload=part
    if(codec==='blosc'){
     const header=new DataView(part.buffer,part.byteOffset,part.length)
     requireData(header.getUint32(4,true)===product(chunks)*Number(dtype[2])&&header.getUint32(4,true)<=limit&&
      header.getUint32(12,true)===part.length,'Invalid Blosc header')
     payload=await new pack.Blosc().decode(part)
    }else if(codec)payload=await uncompress(part,codec==='gzip'?'gzip':'deflate')
    const chunk=numeric(payload,dtype,product(chunks))
    const [a,b,c=1]=chunks,[nx,ny,nz=1]=shape,x0=start[0]*a,y0=start[1]*b,z0=(start[2]||0)*c
    for(let x=0;x<Math.min(a,nx-x0);x++)for(let y=0;y<Math.min(b,ny-y0);y++){
     const p=(x*b+y)*c
     out.set(chunk.subarray(p,p+Math.min(c,nz-z0)),((x+x0)*ny+y+y0)*nz+z0)
    }
   }
   return out
  })
 }
}
// Sercel-style extended header, single demultiplexed IEEE field record.
function segd(bytes){
 // Walk every record before presenting choices. Decode only the selected shot.
 let start=0,record=0
 while(start<bytes.length){
  const b=bytes.subarray(start),d=new DataView(bytes.buffer,bytes.byteOffset+start,b.length)
  const u=i=>d.getUint32(i)
  function bcd(i){
   const x=b[i]
   requireData(x%16<10&&(x>>4)<10,'Extended SEG-D counts unsupported')
   return 10*(x>>4)+x%16
  }
  requireData(++record<=256&&b.length>=96,'Unexpected SEG-D trailer or more than 256 shots')
  const code=d.getUint16(2),width=({[0x8036]:3,[0x8038]:4,[0x8058]:4,[0x8080]:8})[code]
  requireData(width&&b[11]>>4===2&&b[27]===1&&b[29]===0&&bcd(30)>=2,'Expected SEG-D 8036, 8038, 8058 or 8080 with one scan and two additional headers')
  const h=96+32*bcd(28),dt=u(h+4)/1000,count=u(h+8),n=u(h+32)
  let p=h+32*(bcd(30)+bcd(31))
  requireData(count>0&&count<=300000&&n>0&&count*n<=16000000&&dt>0&&dt===b[22]/16&&u(h+12)===0&&u(h+16)===count,'Check extended SEG-D counts, auxiliaries or interval')
  const offsets=new Uint32Array(count)
  for(let t=0;t<count;t++){
   const extensions=b[p+9]
   requireData(b[p+2]===1&&extensions<=7,'Unsupported SEG-D trace header')
   if(extensions){
    const size=u(p+26)>>>8
    requireData(!size||size===n,'Variable SEG-D trace lengths')
   }
   p+=20+32*extensions
   offsets[t]=p
   p+=width*n
   requireData(p<=b.length,'Truncated SEG-D samples')
  }
  add('Record '+record+' · Shot '+u(h+36)+' · '+code.toString(16)+' · raw trace order only',[count,n],()=>{
   const samples=new Float32Array(n*count)
   let i=0
   for(const offset of offsets){
    for(let k=0,q=offset;k<n;k++,q+=width){
     const x=code===0x8036?(d.getInt16(q)<<8)|b[q+2]:
      code===0x8038?d.getInt32(q):code===0x8080?d.getFloat64(q):d.getFloat32(q)
     samples[i++]=x
     requireData(!Number.isFinite(x)||Number.isFinite(samples[i-1]),'SEG-D value exceeds float32 range')
    }
   }
   return samples
  },{inline:[1,1],crossline:[1,1],vertical:[0,dt,'ms']})
  start+=p
 }
}
// OpendTect CBVS v2 single-file rectangular grid, no positional auxiliaries.
function cbvs(b){
 const d=new DataView(b.buffer)
 requireData(text(b.slice(0,3))==='dGB'&&b[3]===1&&b[4]===2&&!b[5]&&b[6]!==1,'Expected regular little-endian CBVS v2 without auxiliaries')
 let p=16
 function int(){p+=4;return d.getInt32(p-4,true)}
 function real(){p+=4;return d.getFloat32(p-4,true)}
 function skipText(){const n=int();requireData(n>=0&&p+n<=b.length,'Invalid CBVS text');p+=n}
 skipText()
 requireData(int()===1,'Expected one CBVS component')
 skipText();int()
 requireData([0x112,0x102].includes(int()),'Expected uncompressed little-endian float32')
 const origin=real(),step=real(),n=int()
 requireData(real()===0&&real()===1&&int()===1&&int()===1,'Expected unscaled regular CBVS with single traces')
 const i=int(),j=int(),endI=int(),endJ=int(),di=int(),dj=int()
 const shape=[1+(endI-i)/di,1+(endJ-j)/dj,n]
 p+=48;int();skipText()
 const length=product(shape)*4
 requireData(di>0&&dj>0&&step>0&&Number.isFinite(origin)&&
  (p+length===b.length||p+length+8===b.length&&d.getUint32(p+length,true)===0&&text(b.slice(-3))==='BGd'),'Unsupported CBVS layout')
 add('CBVS · confirm vertical units',shape,()=>numeric(b.subarray(p,p+length),'<f4',product(shape)),
  {inline:[i,di],crossline:[j,dj],vertical:[origin,step,'?']})
}
function las(bytes){
 requireData(bytes.length<=16000000&&text(bytes.slice(0,4))!=="LASF",'Choose an ASCII Log file, not LAS point clouds')
 let section='',nil=-999.25
 const curves=[],rows=[]
 for(const raw of text(bytes).split(/\r?\n/)){
  const line=raw.trim()
  if(!line||line.startsWith('#'))continue
  if(line.startsWith('~')){section=line[1]?.toUpperCase();continue}
  const field=line.match(/^([^\s.]+)\s*\.([^\s:]*)\s*([^:]*)/)
  if(section==='V'&&/^WRAP\s*\./i.test(line))requireData(/\.\s*NO\b/i.test(line),'Wrapped LAS is unsupported')
  if(section==='W'&&field?.[1].toUpperCase()==='NULL')nil=Number(field[3])
  if(section==='C'&&field)curves.push(field[1]+(field[2]?' ('+field[2]+')':''))
  if(section==='A'){
   requireData((rows.length+1)*curves.length<=2000000,'Log exceeds two million values')
   const cells=line.includes(',')?line.split(',').map(x=>x.trim()):line.split(/\s+/)
   requireData(cells.every(Boolean),'Blank LAS value')
   const values=cells.map(Number)
   requireData(values.length===curves.length&&values.every(Number.isFinite)&&values[0]!==nil,'Invalid LAS row or missing index')
   rows.push(values.map(x=>x===nil?NaN:x))
  }
 }
 requireData(curves.length>=2&&rows.length&&curves.length<=256,'Expected LAS curve and ASCII sections')
 const data=new Float64Array(rows.length*curves.length)
 rows.forEach((r,i)=>data.set(r,i*curves.length))
 postMessage({curves,data},[data.buffer])
}
// Local OpenVDS HueDataStore. Narrow profile verified against SEGYImport.
function vds(b){
 const d=new DataView(b.buffer),u=p=>d.getUint32(p,true),ptr=p=>Number(d.getBigUint64(p,true))
 const string=(p,n)=>text(b.subarray(p,p+n)).split('\0')[0]
 const dir=ptr(16),stride=32+u(28)
 requireData(string(0,12)==='HueDataStore'&&u(12)===65536&&u(24)>=2&&stride===72&&
  string(dir+20,4)==='JSON'&&string(dir+32,40)==='VolumeDataLayout','Unsupported VDS directory')
 const j=ptr(dir),start=ptr(ptr(j+16)),len=u(ptr(j+16)+8)
 requireData(len>0&&len<4000000&&start+len<=b.length,'Invalid VDS metadata')
 const {axisDescriptors:axes,channelDescriptors:channels,layoutDescriptor:layout}=JSON.parse(string(start,len))
 const [z,x,y]=axes,c=channels[0],brick=Number(layout.brickSize.split('_')[1])
 requireData(axes.length===3&&x.name==='Crossline'&&y.name==='Inline'&&['ms','m'].includes(z.unit)&&
  c.format==='Format_R32'&&c.components==='Components_1'&&c.channelMapping==='Direct'&&
  !layout.positiveMargin&&!layout.negativeMargin&&Number.isSafeInteger(brick)&&brick>0,'Expected a margin-free Float32 inline/crossline VDS')
 const layer=dir+stride,h=ptr(layer),shape=[y.numSamples,x.numSamples,z.numSamples]
 const [ny,nx,nz]=shape,count=product(shape.map(n=>Math.ceil(n/brick)))
 requireData(string(layer+32,40)==='Dimensions_012LOD0'&&string(layer+20,4)==='VDS '&&
  u(layer+8)===count&&count<=u(layer+16)&&u(layer+24)===8&&u(layer+28)===12&&u(h+16)===0,
  'Only uncompressed single-page VDS amplitude layers are supported')
 const pair=a=>[a.coordinateMin,a.numSamples===1?1:(a.coordinateMax-a.coordinateMin)/(a.numSamples-1)]
 add(c.name+' · raw channel 0',shape,()=>{
  const out=new Float32Array(product(shape))
  let entry=ptr(h+28)
  for(let i=0;i<ny;i+=brick)for(let j=0;j<nx;j+=brick)for(let k=0;k<nz;k+=brick){
   const p=ptr(entry),a=Math.min(ny-i,brick),bSize=Math.min(nx-j,brick),size=Math.min(nz-k,brick)
   requireData(u(entry+8)===24+a*bSize*size*4&&u(p)===3&&u(p+4)===size&&u(p+8)===bSize&&
    u(p+12)===a&&u(p+16)===3&&u(p+20)===1,'Unsupported, missing or compressed VDS brick')
   let pos=p+24
   for(let l=i;l<i+a;l++)for(let m=j;m<j+bSize;m++)for(let t=k;t<k+size;t++,pos+=4){
    const v=d.getFloat32(pos,true)
    out[(l*nx+m)*nz+t]=c.useNoValue&&v===Math.fround(c.noValue)?NaN:v
   }
   entry+=24
  }
  return out
 },{inline:pair(y),crossline:pair(x),vertical:[...pair(z),z.unit]})
}
// RP66 v1 visible records, whole segments, one frame with scalar numeric channels.
function dlis(b){
 const d=new DataView(b.buffer),channels=new Map(),rows=[]
 let p=80,end=0,frame,keys
 const check=ok=>requireData(ok,'Unsupported DLIS record, template or channel representation')
 const byte=()=>{check(p<end);return b[p++]}
 function uint(){
  const first=byte()
  if(first<128)return first
  if(first<192)return (first-128)*256+byte()
  return (first-192)*16777216+byte()*65536+byte()*256+byte()
 }
 function ident(){const len=byte();p+=len;check(p<=end);return text(b.subarray(p-len,p))}
 const name=()=>JSON.stringify([uint(),byte(),ident()])
 function scalar(code){
  if(code===18)return uint()
  if([19,27].includes(code))return ident()
  if(code===23)return name()
  const type=({2:'Float32',7:'Float64',12:'Int8',13:'Int16',14:'Int32',15:'Uint8',16:'Uint16',17:'Uint32'})[code]
  check(type)
  const value=d['get'+type](p);p+=Number(type.match(/\d+/)[0])/8;check(p<=end)
  return value
 }
 function attribute(tag,base={}){
  check(tag>>5===1)
  const key=tag&16?ident():base.key,count=tag&8?uint():base.count??1
  const code=tag&4?byte():base.code
  if(tag&2)ident()
  check(count<=256)
  const values=tag&1?Array.from({length:count},()=>scalar(code)):base.values
  return {key,count,code,values}
 }
 function objects(){
  check(byte()===240)
  const set=ident()
  check(set==='CHANNEL'||set==='FRAME')
  const template=[]
  while(p<end&&b[p]>>5===1)template.push(attribute(byte()))
  while(p<end){
   check(byte()===112)
   const id=name(),fields=new Map()
   for(const t of template){
    if(p===end||b[p]>>5===3)fields.set(t.key,t.values)
    else if(b[p]===0)p++
    else fields.set(t.key,attribute(byte(),t).values)
   }
   if(set==='CHANNEL'){
    const dims=fields.get('DIMENSION')||[1]
    check(!channels.has(id)&&dims.every(v=>v===1))
    const unit=fields.get('UNITS')?.[0]
    channels.set(id,{code:fields.get('REPRESENTATION-CODE')?.[0],label:JSON.parse(id)[2]+(unit?' ('+unit+')':'')})
   }else{
    check(!frame);frame=id;keys=fields.get('CHANNELS')
    check(keys?.length>0&&keys.every(k=>channels.has(k)))
   }
  }
 }
 check(text(b.slice(4,15))==='V1.00RECORD')
 while(p<b.length){
  const stop=p+d.getUint16(p)
  check(stop<=b.length&&stop>=p+4&&d.getUint16(p+2)===0xff01);p+=4
  while(p<stop){
   const next=p+d.getUint16(p),flags=b[p+2],type=b[p+3]
   check(next>=p+4&&next<=stop&&!(flags&126))
   p+=4;end=next-(flags&1?b[next-1]:0);check(end>=p)
   if(flags&128){
    if(type===3||type===4)objects()
   }else if(type===0){
    check(name()===frame&&keys)
    while(p<end){
     check((rows.length+1)*(keys.length+1)<=2000000)
     rows.push([uint(),...keys.map(k=>scalar(channels.get(k).code))])
    }
   }else check(type===127)
   p=next
  }
 }
 check(rows.length)
 const curves=['Frame number',...keys.map(k=>channels.get(k).label)]
 const data=new Float64Array(rows.length*curves.length)
 rows.forEach((r,i)=>data.set(r,i*curves.length))
 postMessage({curves,data},[data.buffer])
}
onmessage=async({data:{file,index,paths,epc}})=>{
 try{
  if(index!=null){
   const item=items[index],array=await item.read()
   requireData(array?.length===product(item.shape)&&typeof array[0]==='number','Invalid numeric dataset')
   const values=Float32Array.from(array)
   postMessage({values},[values.buffer]);return
  }
  requireData(file.size<=limit,'Browser exchange limit is 128 MiB per input')
  const bytes=new Uint8Array(await file.arrayBuffer()),ext=file.name.toLowerCase().split('.').pop()
  if(epc){
   const xml=unzip(bytes,k=>/Property[^/]*\.xml$/i.test(k))
   return postMessage({xml:Object.values(xml).map(text)})
  }
  if(ext==='las')return las(bytes)
  if(ext==='dlis')return dlis(bytes)
  if(ext==='vds')vds(bytes)
  else if(ext==='segd'||ext==='sgd')segd(bytes)
  else if(ext==='cbvs')cbvs(bytes)
  else if(ext==='zip')zarr(bytes)
  else if(text(bytes.slice(0,3))==='CDF')netcdf(bytes)
  else if(ext==='mat'&&text(bytes.slice(0,10))!=='MATLAB 7.3')await matlab(bytes)
  else await hdf(bytes,ext==='mat',paths)
  requireData(items.length,'No supported 2D or 3D numeric arrays up to 16 million samples')
  postMessage({catalog:items.map(({read,...info})=>info)})
 }catch(e){postMessage({error:e.message||'Unsupported layout'})}
}
