'use strict';
function read3mf(buffer,limit){
  const fail=msg=>{throw Error('3MF：'+msg);};
  let total=0;
  const entries=fflate.unzipSync(new Uint8Array(buffer),{filter:file=>{
    if(!/\.model$|^_rels\/.rels$/i.test(file.name))return false;
    total+=file.originalSize;
    if(total>64*1024*1024)fail('解压后的模型超过 64 MiB');
    return true;
  }});
  function xml(path){
    if(!Object.prototype.hasOwnProperty.call(entries,path))fail('缺少模型部件 '+path);
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(entries[path]),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)fail('XML 格式无效');
    return doc.documentElement;
  }
  const children=(el,tag)=>Array.from(el.children).filter(e=>e.localName===tag);
  const number=(el,key)=>{
    const value=el.getAttribute(key);
    if(value===null||!value.trim()||!Number.isFinite(Number(value)))fail('坐标或索引无效');
    return Number(value);
  };
  function transform(el){
    const value=el.getAttribute('transform');
    if(!value)return identity;
    const t=value.trim().split(/\s+/).map(Number);
    if(t.length!==12||!t.every(Number.isFinite))fail('装配变换无效');
    return [t[0],t[3],t[6],t[9],t[1],t[4],t[7],t[10],t[2],t[5],t[8],t[11],0,0,0,1];
  }
  function partPath(base,target){
    const url=new URL(target,new URL(base,'https://package.invalid/'));
    if(url.origin!=='https://package.invalid')fail('无法读取外部部件');
    return decodeURIComponent(url.pathname.slice(1));
  }
  const docs=new Map(), units={micron:.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000};
  function model(path){
    if(docs.has(path))return docs.get(path);
    const root=xml(path), objects=new Map(), resources=children(root,'resources')[0];
    const scale=units[root.getAttribute('unit')||'millimeter'];
    if(!resources||!Number.isFinite(scale))fail('缺少资源或单位未知');
    for(const obj of children(resources,'object'))objects.set(obj.getAttribute('id'),obj);
    const doc={root,objects,scale,path};docs.set(path,doc);return doc;
  }
  const relation=children(xml('_rels/.rels'),'Relationship').find(r=>(r.getAttribute('Type')||'').endsWith('/3dmodel'));
  if(!relation)fail('缺少主模型关系');
  const main=model(partPath('',relation.getAttribute('Target'))),build=children(main.root,'build')[0];
  if(!build)fail('缺少装配清单');
  const out=new Triangles(limit),active=new Set(),cache=new Map();
  let visits=0;
  function place(item,doc,parent){
    const path=item.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06','path');
    const source=path?model(partPath(doc.path,path)):doc;
    const obj=source.objects.get(item.getAttribute('objectid'));
    if(!obj||active.has(obj)||active.size>100||++visits>100000)fail('装配引用无效或过多');
    const world=multiply(parent,transform(item));
    const ratio=source.scale/doc.scale;
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)world[i*4+j]*=ratio;
    active.add(obj);
    const mesh=children(obj,'mesh')[0],parts=children(obj,'components')[0];
    if(mesh){
      if(!cache.has(obj)){
        const v=children(mesh,'vertices')[0],t=children(mesh,'triangles')[0];
        if(!v||!t)fail('网格不完整');
        const pos=new Float64Array(v.children.length*3);
        children(v,'vertex').forEach((el,i)=>['x','y','z'].forEach((key,k)=>pos[i*3+k]=number(el,key)));
        const triangles=children(t,'triangle').map(el=>['v1','v2','v3'].map(key=>number(el,key)));
        cache.set(obj,{pos,triangles});
      }
      const {pos,triangles}=cache.get(obj);
      for(const face of triangles)out.triangle(pos,...face,world);
    }else if(parts){for(const component of children(parts,'component'))place(component,source,world);}
    else fail('该对象没有可显示的网格');
    active.delete(obj);
  }
  const base=identity.slice();base[0]=base[5]=base[10]=main.scale;
  for(const item of children(build,'item'))place(item,main,base);
  return out.finish();
}
