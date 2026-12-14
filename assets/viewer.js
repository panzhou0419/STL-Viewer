'use strict';
const $=id=>document.getElementById(id);
const canvas=$('canvas'), gl=canvas.getContext('webgl',{alpha:true,antialias:true});
if(!gl){$('status').textContent='无法启动三维视图，请检查系统 WebView 是否支持 WebGL。';$('files').disabled=true;throw Error('WebGL unavailable');}
function shader(type,source){
  const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  return s;
}
const program=gl.createProgram();
gl.attachShader(program,shader(gl.VERTEX_SHADER,`
attribute vec3 p,n; uniform vec3 shift; uniform float scale; uniform vec4 camera; uniform vec2 pan,aspect; varying float light;
vec3 rotate(vec3 v){float x=camera.x*v.x-camera.y*v.y;float y=camera.y*v.x+camera.x*v.y;return vec3(x,camera.z*y+camera.w*v.z,camera.w*y-camera.z*v.z);}
void main(){vec3 v=rotate(p*scale+shift);gl_Position=vec4((v.xy*aspect)+pan,v.z*0.8,1.);light=dot(rotate(n),normalize(vec3(-0.45,0.65,-0.75)));}
`));
gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
precision mediump float;uniform vec3 color;varying float light;void main(){float l=gl_FrontFacing?light:-light;gl_FragColor=vec4(color*(0.62+0.38*l)+0.08*max(l,0.),1.);}
`));
gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
const loc={};for(const k of ['shift','scale','camera','pan','aspect','color'])loc[k]=gl.getUniformLocation(program,k);
const p=gl.getAttribLocation(program,'p'),n=gl.getAttribLocation(program,'n');
gl.enableVertexAttribArray(p);gl.enableVertexAttribArray(n);
const colors=['#5cb297','#e3a859','#809fd6','#cd879b','#a5b966'];
let models=[], serial=0, yaw=-0.52, tilt=0.56, zoom=1, pan=[0,0], radius=1, origin=[0,0,0];
// World axes are X right, Y back and Z up. Each normal points out of its face.
const halfTurn=Math.PI, quarterTurn=Math.PI/2;
const views=[
  {label:'上',axis:2,sign:1,yaw:0,tilt:quarterTurn,fill:'#c8ead5'},
  {label:'下',axis:2,sign:-1,yaw:0,tilt:-quarterTurn,fill:'#c8ead5'},
  {label:'左',axis:0,sign:-1,yaw:quarterTurn,tilt:0,fill:'#79af99'},
  {label:'右',axis:0,sign:1,yaw:-quarterTurn,tilt:0,fill:'#79af99'},
  {label:'前',axis:1,sign:-1,yaw:0,tilt:0,fill:'#a2d4ba'},
  {label:'后',axis:1,sign:1,yaw:halfTurn,tilt:0,fill:'#a2d4ba'}
];
const cube=$('cube'), menu=$('direction-menu'), directionButton=$('directions');
function toggleDirections(show){
  menu.hidden=!show;
  directionButton.setAttribute('aria-expanded',String(show));
}
directionButton.onclick=()=>toggleDirections(menu.hidden);
document.addEventListener('pointerdown',e=>{
  if(!menu.hidden && !e.target.closest('.orientation'))toggleDirections(false);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && !menu.hidden){toggleDirections(false);directionButton.focus();}
});
const faces=views.map(view=>{
  const button=document.createElement('button');
  button.textContent=view.label;
  button.onclick=()=>{
    yaw=view.yaw;tilt=view.tilt;draw();
    toggleDirections(false);directionButton.focus();
  };
  menu.appendChild(button);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
    const point=[0,0,0];point[view.axis]=view.sign;
    point[(view.axis+1)%3]=u;point[(view.axis+2)%3]=v;
    return point;
  });
  const group=document.createElementNS(cube.namespaceURI,'g');
  const polygon=document.createElementNS(cube.namespaceURI,'polygon');
  polygon.setAttribute('fill',view.fill);polygon.setAttribute('stroke','#40765e');
  const text=document.createElementNS(cube.namespaceURI,'text');
  text.textContent=view.label;group.append(polygon,text);cube.appendChild(group);
  return {view,button,corners,group,polygon,text};
});
function updateCube(){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt);
  const towardEye=[-sy*ct,-cy*ct,st];
  for(const {view,button,corners,group,polygon,text} of faces){
    const facing=towardEye[view.axis]*view.sign;
    button.setAttribute('aria-pressed',String(facing>0.999999));
    group.style.display=facing>0.00001?'':'none';
    if(facing<=0.00001)continue;
    const points=corners.map(([x,y,z])=>[24*(cy*x-sy*y),-24*(st*(sy*x+cy*y)+ct*z)]);
    polygon.setAttribute('points',points.map(p=>p.join(',')).join(' '));
    text.setAttribute('x',points.reduce((sum,p)=>sum+p[0],0)/4);
    text.setAttribute('y',points.reduce((sum,p)=>sum+p[1],0)/4);
    text.style.visibility=facing>.28?'visible':'hidden';
  }
}
function add(mesh,name,demo=false){
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
  if(gl.getError()!==gl.NO_ERROR){gl.deleteBuffer(buffer);throw Error('图形内存不足');}
  delete mesh.data;models.push({...mesh,buffer,name,demo,visible:true,color:colors[serial++%colors.length]});
}
function remove(m){gl.deleteBuffer(m.buffer);models=models.filter(x=>x!==m);}
function frame(){
  const shown=models.filter(m=>m.visible);
  let cursor=0;
  const gap=shown.reduce((v,m)=>Math.max(v,m.unit),0)*0.12;
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const m of shown){
    m.position=m.center.slice();
    if($('layout').value==='spread'){m.position=[cursor+m.size[0]/2,0,0];cursor+=m.size[0]+gap;}
    for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],m.position[k]-m.size[k]/2);hi[k]=Math.max(hi[k],m.position[k]+m.size[k]/2);}
  }
  if(shown.length){origin=lo.map((x,k)=>(x+hi[k])/2);radius=Math.hypot(...hi.map((x,k)=>x-lo[k]))/2||1;}
  pan=[0,0];zoom=1;draw();
}
function draw(){
  updateCube();
  const ratio=Math.min(window.devicePixelRatio||1,2),w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform4f(loc.camera,Math.cos(yaw),Math.sin(yaw),Math.sin(tilt),Math.cos(tilt));gl.uniform2fv(loc.pan,pan);
  gl.uniform2f(loc.aspect,zoom*.92*Math.min(1,h/w),zoom*.92*Math.min(1,w/h));
  for(const m of models.filter(m=>m.visible)){
    gl.bindBuffer(gl.ARRAY_BUFFER,m.buffer);gl.vertexAttribPointer(p,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(n,3,gl.FLOAT,false,24,12);
    gl.uniform1f(loc.scale,m.unit/radius);gl.uniform3fv(loc.shift,m.position.map((x,k)=>(x-origin[k])/radius));
    gl.uniform3fv(loc.color,[1,3,5].map(i=>parseInt(m.color.slice(i,i+2),16)/255));gl.drawArrays(gl.TRIANGLES,0,m.count*3);
  }
}
function refresh(){
  $('list').textContent='';$('count').textContent=String(models.length);
  for(const m of models){
    const row=document.createElement('div');row.className='row';
    const dot=document.createElement('i');dot.className='dot';dot.style.background=m.color;
    const label=document.createElement('div');label.className='name';label.textContent=m.name;
    const detail=document.createElement('small');detail.textContent=m.count.toLocaleString()+' 个三角面';label.appendChild(detail);
    const toggle=document.createElement('button');toggle.textContent=m.visible?'隐藏':'显示';toggle.onclick=()=>{m.visible=!m.visible;refresh();};
    const del=document.createElement('button');del.textContent='移除';del.onclick=()=>{remove(m);refresh();};
    row.append(dot,label,toggle,del);$('list').appendChild(row);
  }
  frame();
}
const sidecarExtensions=new Set(['bin','mtl','png','jpg','jpeg','webp','ktx','ktx2','dds','tga','bmp']);
const extension=name=>name.split('.').pop().toLowerCase();
async function asset(path,binary=false){
  const res=await fetch(path);
  if(!res.ok)throw Error('无法加载离线解析器');
  return binary?res.arrayBuffer():res.text();
}
async function convertModel(name,buf,extras,limit){
  const cad=['step','stp','iges','igs','brep','brp'].includes(extension(name));
  const engine=cad?'occt-import-js':'assimpjs';
  const base='vendor/'+engine;
  const [geometry,library,adapter,wasm]=await Promise.all([
    asset('geometry.js'),asset(base+'.js'),asset('imports-worker.js'),asset(base+'.wasm',true)
  ]);
  const url=URL.createObjectURL(new Blob([geometry,'\n',library,'\n',adapter],{type:'text/javascript'}));
  let worker;
  try{
    worker=new Worker(url);
    return await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('转换超时，请简化模型后重试')),120000);
      worker.onmessage=e=>{clearTimeout(timer);e.data.error?fail(Error(e.data.error)):ok(e.data.positions);};
      worker.onerror=()=>{clearTimeout(timer);fail(Error('无法运行模型解析器，请更新系统 WebView 或简化模型'));};
      worker.postMessage({name,buf,extras,limit,wasm},[buf,wasm]);
    });
  }finally{if(worker)worker.terminate();URL.revokeObjectURL(url);}
}
function remainingFaces(){
  return maxTriangles-models.reduce((sum,m)=>sum+(m.demo?0:m.count),0);
}
async function importBuffer(buf,name,extras=[]){
  const ext=extension(name),limit=remainingFaces();
  let mesh;
  if(ext==='stl')mesh=parseSTL(buf);
  else if(ext==='3mf')mesh=makeMesh(read3mf(buf,limit));
  else mesh=makeMesh(await convertModel(name,buf,extras,limit));
  if(mesh.count>remainingFaces())throw Error('场景最多支持 60 万个三角面');
  add(mesh,name);models.filter(m=>m.demo).forEach(remove);refresh();
}
// Android supplies one bounded chunk per call so large models never cross the bridge as one string.
let externalWork=Promise.resolve();
function openExternal(token,name){
  externalWork=externalWork.then(async()=>{
    const parts=[];
    try{
      $('status').textContent='正在读取 '+name;
      while(true){
        const encoded=StlInput.read(token);
        if(encoded===null || encoded==='!')throw Error('无法读取文件或文件超过 64 MB');
        if(!encoded)break;
        const bytes=atob(encoded), chunk=new Uint8Array(bytes.length);
        for(let i=0;i<bytes.length;i++)chunk[i]=bytes.charCodeAt(i);
        parts.push(chunk);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      const buf=await new Promise((ok,fail)=>{
        const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(Error('读取失败'));
        reader.readAsArrayBuffer(new Blob(parts));
      });
      await importBuffer(buf,name);$('status').textContent='';
    }catch(err){$('status').textContent=name+'：'+err.message;}
    finally{StlInput.close(token);}
  });
}
$('center').onclick=()=>{pan=[0,0];draw();};
$('files').onchange=async e=>{
  const input=e.target,files=Array.from(input.files),errors=[];input.value='';input.disabled=true;
  const readFile=f=>new Promise((ok,fail)=>{
    const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(Error('读取失败'));reader.readAsArrayBuffer(f);
  });
  const extras=[], mains=files.filter(f=>!sidecarExtensions.has(extension(f.name)));
  try {
    let extraBytes=0;
    for(const f of files.filter(f=>sidecarExtensions.has(extension(f.name)))){
      extraBytes+=f.size;
      if(extraBytes>64*1024*1024)throw Error('配套文件合计超过 64 MiB');
      extras.push({name:f.name,buf:await readFile(f)});
    }
    if(!mains.length)throw Error('请同时选择主模型文件');
    for(const f of mains){
      $('status').textContent='正在读取 '+f.name;
      try{
        if(f.size>64*1024*1024)throw Error('文件超过 64 MiB');
        await importBuffer(await readFile(f),f.name,extras);
      }catch(err){errors.push(f.name+'：'+err.message);}
    }
  }catch(err){errors.push(err.message);}
  finally{input.disabled=false;$('status').textContent=errors.join('\n');}
};
$('fit').onclick=frame;$('layout').onchange=frame;
const points=new Map(),clampZoom=z=>Math.max(.05,Math.min(50,z));
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);};
canvas.onpointermove=e=>{
  if(!points.has(e.pointerId))return;
  const old=points.get(e.pointerId),x=e.clientX,y=e.clientY,dx=x-old[0],dy=y-old[1];
  points.set(e.pointerId,[x,y]);
  if(points.size===1){yaw+=dx*.009;tilt=Math.max(-1.57,Math.min(1.57,tilt+dy*.009));}
  if(points.size===2){
    const other=Array.from(points.entries()).find(([id])=>id!==e.pointerId)[1];
    const a=Math.hypot(old[0]-other[0],old[1]-other[1]),b=Math.hypot(x-other[0],y-other[1]);
    if(a>1&&b>1)zoom=clampZoom(zoom*b/a);
    pan[0]+=dx/canvas.clientWidth;pan[1]-=dy/canvas.clientHeight;
  }draw();
};
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>points.delete(e.pointerId);
canvas.onwheel=e=>{e.preventDefault();zoom=clampZoom(zoom*Math.exp(-e.deltaY*.001));draw();};
window.addEventListener('resize',draw);
add(exampleMesh(),'示例 · 齿轮',true);refresh();
