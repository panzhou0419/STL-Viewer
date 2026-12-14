'use strict';
// Row-major affine transforms acting on column vectors.
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b){
  const m=new Array(16).fill(0);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++)m[4*i+j]+=a[4*i+k]*b[4*k+j];
  return m;
}
class Triangles{
  constructor(limit){this.limit=limit;this.used=0;this.blocks=[];}
  triangle(vertices,a,b,c,m){
    if(this.used>=this.limit*9)throw Error('超出场景面数上限');
    for(const index of [a,b,c]){
      const k=index*3;
      if(!Number.isInteger(index)||index<0||k+2>=vertices.length)throw Error('模型顶点索引无效');
      const x=vertices[k],y=vertices[k+1],z=vertices[k+2];
      if(this.used%9216===0)this.blocks.push(new Float32Array(9216));
      const block=this.blocks[this.blocks.length-1];
      for(let r=0;r<3;r++)block[this.used++%9216]=m[r*4]*x+m[r*4+1]*y+m[r*4+2]*z+m[r*4+3];
    }
  }
  finish(){
    if(!this.used)throw Error('文件中没有可显示的三角面');
    const data=new Float32Array(this.used);
    this.blocks.forEach((b,i)=>data.set(b.subarray(0,Math.min(b.length,this.used-i*b.length)),i*b.length));
    return data;
  }
}
