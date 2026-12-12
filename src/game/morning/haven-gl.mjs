// PlayCanvas 2.24 adapter for Haven v40. Install once, after setting up the
// scene air, terrain, grass and water but before the first shader compilation.
// Use the same final island-look hooks, including its authored meadow and rock
// parameters. Convert only the named game chunks. The engine supplies its
// native diffuse texture, colour decoding and lighting for GLSL.
import {ShaderChunks} from 'playcanvas';

const locals = {
 bool:'awTall awStalk awStalkTuft churn',
 vec2:'i f u dir off away ab fwd outward push awRoot2 awWindV awWindDir awAcross awLeanDir awCurveV awTiltV awPress awPd0 awPd awDir2 awArcP awFace2 awEye2 awEyeSide uv slope i0 f0 v1 v2 v3 c1 c2 c3 o w dv mid fl side vh sun sunH a12 a13 lean',
 vec3:'clean tinted organic pigment buttercup poppy scattered deepBlue indirect awRoot0 awGround awUp awRootP awToEye awRip awTiltD awTiltAxis awUpT awUpW awBend3 awBendDir awCentre awTan awFace3 awF0 awAxis awWidthDir awPos awFaceN awN awTipC awCol awSun meadowField authoredTip shortTip tallTip authoredBase authoredDry lawnDry lawnRoot awGreen awAmber stained light original muted foliage correction floored fieldTurf trampled fieldBase shadedStone stone distantStone hazed face response sand sky behind p3 n0 along tA tB body inside vv above hs warm shadowTint tint col foamLight horizon sunColor',
 vec4:'info best awBox awTr wl',
 AwBoils:'wb'
};
const types=new Map(Object.entries(locals).flatMap(([t,n])=>n.split(' ').map(s=>[s,t])));
function local(name,expr,source){
 if(name==='o')return expr.includes('smoothstep')?'float':'vec2';
 if(name==='away')return expr.includes('pow(')?'float':'vec2';
 if(name==='q')return expr.includes('fract(vec3')?'vec3':'vec2';
 if(name==='c')return /i0\s*\+|waterCentre\.xy/.test(expr)?'vec2':'float';
 if(name==='s')return expr.includes('cshadeSun')?'vec3':'float';
 if(name==='a')return 'float';
 if(name==='u')return expr.includes('clamp(')?'float':'vec2';
 if(name==='d')return expr.includes('normalize(dIn)')?'vec3':'float';
 if(name==='v')return expr.includes('normalize(')?'vec3':'float';
 if(name==='n')return expr.includes('dNormalW')?'vec3':'float';
 if(name==='p')return 'vec3';
 if(name==='r')return expr.includes('reflect(')?'vec3':'float';
 if(name==='field')return expr.includes('aw40Meadow')?'vec3':'float';
 if(name==='side')return expr.includes('vec2(')?'vec2':'float';
 if(name==='along')return expr.includes('vec3(')?'vec3':'float';
 if(name==='slope')return expr.includes('vec2(')?'vec2':'float';
 if(name==='w'||name==='ww')return expr.includes('awWhiteAt(')?'vec4':'vec2';
 if(name==='i'&&expr==='-1'||name==='j')return 'int';
 if(name==='f')return expr.includes('vec2(')||expr.includes('awWaterCoords(')||expr.includes('p - i')?'vec2':'float';
 if(name==='fwd'||name==='dir'||name==='off')return 'vec2';
 return types.get(name)??'float';
}
function convert(s){
 return s.replace(/\/\/[^\n]*/g,'').replaceAll('f32','float').replaceAll('mat4x4f','mat4')
 .replace(/vec([234])f/g,'vec$1')
 .replace(/var (\w+): texture_2d<float>;/g,'uniform sampler2D $1;')
 .replace(/var \w+: sampler;/g,'')
 .replace(/textureSampleLevel\((\w+),\s*\w+Sampler,/g,'textureLod($1,')
 .replace(/struct AwBoils \{([^}]+)\}/g,(_,body)=>'struct AwBoils {'+body.replace(/(\w+): (\w+),/g,'$2 $1;')+'};')
 .replaceAll('best: ptr<function, vec4>','inout vec4 best').replace(/[*&]best\b/g,'best')
 .replace(/fn (\w+)\(([^)]*)\)(?: -> (\w+))?/g,(_,f,args,t)=>(t??'void')+' '+f+'('+args.replace(/(\w+): (\w+)/g,'$2 $1')+')')
 .replace(/\b(uniform|varying|attribute|var(?:<private>)?|const) (\w+)\s*:\s*(\w+)/g,(_,kind,n,t)=>(kind.startsWith('var')?'':kind+' ')+t+' '+n)
 .replaceAll('uniform.','').replaceAll('output.position','gl_Position').replaceAll('output.','')
 .replaceAll('inverseSqrt','inversesqrt').replaceAll('atan2','atan')
 .replace(/\b(let|var)\s+(\w+)\s*=\s*([^;]+)/g,(_,kind,n,expr)=>local(n,expr.trim(),s)+' '+n+' = '+expr)
 .replaceAll('select(','awSelect(');
}
const selects=['float','vec2','vec3','vec4'].map(t=>t+' awSelect('+t+' a, '+t+' b, bool useB) { return useB ? b : a; }').join('\n')+'\n';
export function installHavenGL(device,root,grass){
 if(!device.isWebGL2 && device.deviceType!=='webgl2')return;
 const wg=ShaderChunks.get(device,'wgsl'),gl=ShaderChunks.get(device,'glsl');
 if(!gl.get('awSceneFogPS'))gl.set('awSceneFogPS',gl.get('fogPS'));
 // The shell already installs native GLSL air and fog before loading Haven.
 for(const name of ['awCloudShadePS','awSunLinePS']){
  const s=wg.get(name);if(!s)throw Error('Missing '+name);
  gl.set(name,convert(s));
 }
 const unique=new Set([grass.material]);
 for(const rc of root.findComponents('render'))for(const mi of rc.meshInstances)unique.add(mi.material);
 const count={};
 for(const mat of unique){
  const src=mat.getShaderChunks('wgsl'),dst=mat.getShaderChunks('glsl');
  for(const key of ['transformInstancingVS','litUserDeclarationVS','litUserCodeVS','litUserMainEndVS','litUserDeclarationPS','awWaterPS','awWaterPlusPS','normalMapPS','opacityPS','diffusePS','emissivePS','fogPS','combinePS']){
   const s=src.get(key);
   if(!s||(!s.includes('aw')&&!s.includes('AWHAZE')&&!s.includes('redPetal')))continue;
   let result;
   if(key==='combinePS'&&s.includes('redPetal')){
    result=gl.get(key).replace('return ret;',convert(s.slice(s.indexOf('let redPetal'),s.indexOf('bluePetal);')+'bluePetal);'.length)));
   }else if(key==='combinePS'&&s.includes('aw40Sky')){
    result='uniform vec3 aw40Sky;\n'+gl.get(key).replace('ret += albedo * dDiffuseLight;', 'ret += albedo * (dDiffuseLight + aw40Sky * (1.0 - smoothstep(0.32,0.93,dVertexNormalW.y)) * litArgs_ao);');
   }else if(key==='combinePS'){
    result='uniform vec3 aw_rockBounce;\n'+gl.get(key).replace('ret += albedo * dDiffuseLight;', 'ret += albedo * (dDiffuseLight + aw_rockBounce * clamp(-litArgs_worldNormal.y, 0.0, 1.0) * litArgs_ao);');
   }else if(key==='diffusePS'&&s.includes('uniform material_diffuse:')){
    const base=wg.get(key).replace(/\n\}\s*$/,'');
    if(!s.includes(base))throw Error('Haven diffuse hook changed');
    const [head,tail]=s.split(base);
    result=convert(head)+gl.get(key).replace(/\n\}\s*$/,'')+convert(tail);
   }else result=convert(s);
   if(key==='litUserCodeVS'||key==='fogPS'||key==='awWaterPlusPS')result='#ifndef AW_SELECT_DEFINED\n#define AW_SELECT_DEFINED\n'+selects+'#endif\n'+result;
   if(result.includes('awTurfMask')){
    result=result.replace('float awTurfMask = 0.0;','');
    result='#ifndef AW_TURF_DEFINED\n#define AW_TURF_DEFINED\nfloat awTurfMask = 0.0;\n#endif\n'+result;
   }
   dst.set(key,result);count[key]=(count[key]??0)+1;
  }
  if(src.size)mat.update();
 }
 for(const key of ['litUserMainEndVS','awWaterPS','awWaterPlusPS','fogPS','combinePS'])if(!count[key])throw Error('Missing GLSL hook '+key);
 return count;
}
