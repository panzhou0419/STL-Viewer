'use strict';
const maxTriangles = 600000;
function parseSTL(buffer) {
  const view = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? view.getUint32(80,true) : 0;
  if (buffer.byteLength === 84 + 50 * count) {
    if (!count || count > maxTriangles) throw Error('面数为零或超过场景容量');
    const vertices = new Float32Array(count * 9);
    for (let i=0;i<count;i++) for (let j=0;j<9;j++)
      vertices[i*9+j] = view.getFloat32(96+i*50+j*4,true);
    return makeMesh(vertices);
  }
  const source = new TextDecoder().decode(buffer);
  const tokens = /\S+/g;
  const word = () => (tokens.exec(source) || [''])[0].toLowerCase();
  const expect = s => { if(word() !== s) throw Error('ASCII STL 结构无效'); };
  const number = () => {
    const s = word(), v = Number(s);
    if (!s || !Number.isFinite(v)) throw Error('坐标或法向量无效');
    return v;
  };
  if (!/^\s*solid\b/i.test(source)) throw Error('无法识别 STL 格式');
  const matches = source.match(/\bfacet\s+normal\b/gi);
  if (!matches || matches.length > maxTriangles) throw Error('面数为零或超过场景容量');
  const vertices = new Float32Array(matches.length*9);
  let offset=0, token;
  while (tokens.lastIndex < source.length && (token=word())) {
    if (token==='solid' || token==='endsolid') {
      while(tokens.lastIndex<source.length && !/[\r\n]/.test(source[tokens.lastIndex])) tokens.lastIndex++;
      continue;
    }
    if(token!=='facet') throw Error('三角面数据无效');
    expect('normal'); number(); number(); number(); expect('outer'); expect('loop');
    for(let i=0;i<3;i++){expect('vertex'); for(let k=0;k<3;k++) vertices[offset++]=number();}
    expect('endloop'); expect('endfacet');
  }
  if(offset!==vertices.length) throw Error('三角面不完整');
  return makeMesh(vertices);
}
function makeMesh(v) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<v.length;i++){
    if(!Number.isFinite(v[i])) throw Error('坐标无效');
    const k=i%3; min[k]=Math.min(min[k],v[i]); max[k]=Math.max(max[k],v[i]);
  }
  const center=min.map((x,k)=>(x+max[k])/2), size=max.map((x,k)=>x-min[k]);
  const unit=Math.max(...size)||1, data=new Float32Array(v.length*2);
  for(let i=0;i<v.length;i+=9){
    const ax=v[i+3]-v[i], ay=v[i+4]-v[i+1], az=v[i+5]-v[i+2];
    const bx=v[i+6]-v[i], by=v[i+7]-v[i+1], bz=v[i+8]-v[i+2];
    const n=[ay*bz-az*by, az*bx-ax*bz, ax*by-ay*bx], length=Math.hypot(...n)||1;
    for(let j=0;j<3;j++) for(let k=0;k<3;k++){
      data[i*2+j*6+k]=(v[i+j*3+k]-center[k])/unit;
      data[i*2+j*6+3+k]=n[k]/length;
    }
  }
  return {data,center,size,unit,count:v.length/9};
}
function exampleMesh(){
  const v=[], steps=96;
  const pt=(i,r,z)=>[r*Math.cos(i*2*Math.PI/steps),r*Math.sin(i*2*Math.PI/steps),z];
  for(let i=0;i<steps;i++){
    const ring=j=>{const r=[29,34,34,29,29,29][j%6];return [[12,-7],[r-1,-7],[r,-6],[r,3],[r-1,4],[20,4],[19,5],[19,10],[18,11],[12,11],[11,10],[11,-6]].map(([rad,z])=>pt(j,rad,z));};
    const a=ring(i),b=ring(i+1);
    for(let j=0;j<a.length;j++){const k=(j+1)%a.length;v.push(...a[j],...b[j],...b[k],...a[j],...b[k],...a[k]);}
  }
  return makeMesh(v);
}
