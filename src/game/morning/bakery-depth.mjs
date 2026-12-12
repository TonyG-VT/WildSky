// v7 low quantizes the mortar onto the dressed return. Use the same depth
// separation in both APIs. A perspective correction in clip space scales
// as 1/d² in the depth buffer, so distant mortar stays on its own wall.
// The original positions, silhouette, UVs, door, sill and contacts are unchanged.
export function bakeryJamb(root,tier){
 if(tier!=='low')return 0;
 const materials=new Set();
 for(const rc of root.findComponents('render'))for(const mi of rc.meshInstances)
  if(mi.material?.name==='AWB_mortar')materials.add(mi.material);
 if(!materials.size)throw Error('Missing v7 mortar');
 for(const m of materials){
  m.shaderChunksVersion='2.24';
  for(const language of ['wgsl','glsl']){
   const chunks=m.getShaderChunks(language);
   const name='litUserMainEndVS';
   const previous=chunks.get(name)??'';
   if(previous.includes('jambDz'))continue;
   const code=language==='wgsl'?
    '\nif (output.position.w != 1.0) { let jambDz = 0.000008 / max(output.position.w, 0.6); output.position = vec4f(output.position.xy,output.position.z-jambDz,output.position.w); }\n':
    '\nif (gl_Position.w != 1.0) { float jambDz = 0.000016 / max(gl_Position.w, 0.6); gl_Position.z -= jambDz; }\n';
   chunks.set(name,previous+code);
  }
  m.update();
 }
 return materials.size;
}
