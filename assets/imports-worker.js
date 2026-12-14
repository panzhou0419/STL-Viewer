'use strict';

const cadReaders={step:'ReadStepFile',stp:'ReadStepFile',iges:'ReadIgesFile',igs:'ReadIgesFile',brep:'ReadBrepFile',brp:'ReadBrepFile'};
async function convert(name,buf,extras,limit,wasm){
  const ext=name.split('.').pop().toLowerCase(), out=new Triangles(limit);
  if(Object.hasOwnProperty.call(cadReaders,ext)){
    const cad=await occtimportjs({wasmBinary:wasm});
    const result=cad[cadReaders[ext]](new Uint8Array(buf),null);
    if(!result.success)throw Error('CAD 文件解析失败');
    for(const mesh of result.meshes){
      const ids=mesh.index.array,pos=mesh.attributes.position.array;
      for(let i=0;i<ids.length;i+=3)out.triangle(pos,ids[i],ids[i+1],ids[i+2],identity);
    }
  }else{
    const assimp=await assimpjs({wasmBinary:wasm});
    const files=new assimp.FileList();
    files.AddFile(name,new Uint8Array(buf));
    for(const side of extras)files.AddFile(side.name,new Uint8Array(side.buf));
    const result=assimp.ConvertFileList(files,'assjson');
    if(!result.IsSuccess()||!result.FileCount())throw Error('格式不受支持、文件损坏，或缺少配套数据文件');
    const model=JSON.parse(new TextDecoder().decode(result.GetFile(0).GetContent()));
    function visit(node,parent){
      const world=multiply(parent,node.transformation||identity);
      for(const id of node.meshes||[]){
        const mesh=model.meshes[id];
        for(const face of mesh.faces)if(face.length===3)out.triangle(mesh.vertices,...face,world);
      }
      for(const child of node.children||[])visit(child,world);
    }
    visit(model.rootnode,identity);
  }
  return out.finish();
}
onmessage=async({data})=>{
  try{
    const positions=await convert(data.name,data.buf,data.extras,data.limit,data.wasm);
    postMessage({positions},[positions.buffer]);
  }catch(e){postMessage({error:e.message||'模型转换失败'});}
};
