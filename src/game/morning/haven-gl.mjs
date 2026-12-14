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

// Water v13 uses the same short names for different types in different chunks.
// Only the four water shaders need these rules. Keep the base water in the well.
function waterLocal(name, expr, source) {
 if(source.includes('fn awFlowEval(')) {
  if(/^[ij]$/.test(name) && expr==='0' || name==='count')return 'int';
  if(/^(awWNoiseD|awFlowFine|awFlowStreaks|awFlowRings)\(/.test(expr))return 'vec3';
  if(expr.startsWith('aw_waterRings[') || name==='skv')return 'vec4';
  if(/^(p3|acc|ring|toEye)$/.test(name))return 'vec3';
  if(/^(du|e0|e1|o0|xa|o|boilG|dv|rd|x|vel|velc|g|fallbackDir|localDir|fl|drift|q|fs|gq|begin|u|i)$/.test(name))return 'vec2';
  if(name==='f' && expr!=='fract(pj)' || expr.startsWith('select(fallbackDir') || expr.startsWith('vec2(') || expr.startsWith('k1 * vec2('))return 'vec2';
  return 'float';
 }
 if(source.includes('fn awPour(')) {
  if(/^(ring|notched|merged12)$/.test(name))return 'bool';
  if(name==='p3')return 'vec3';
  if(name==='i'||name==='u'||expr==='p - i')return 'vec2';
  return 'float';
 }
 if(source.includes('fn awSpray(')) {
  if(name==='froth'||name==='ringBead')return 'bool';
  if(/^(p3|sn|sky|white|thin|sunlit)$/.test(name))return 'vec3';
  if(/^(i|f|u|q|axis)$/.test(name))return 'vec2';
  return 'float';
 }
 if(source.includes('fn awWhiteCalc(')) {
  if(name==='light5')return 'bool';
  if(/^(at|v13w|v13m)$/.test(name))return 'vec4';
  if(name==='i'&&expr==='0')return 'int';
  if(name==='q0'||name==='du')return 'vec2';
  if(name==='warm'||name==='stone'||name==='body'&&expr.startsWith('smoothstep'))return 'float';
 }
 if(source.includes('let awEdge = uniform.aw_waterFlowEdge')) {
  if(name==='awEdge')return 'vec4';
  if(name==='awGrey'||name==='awHue')return 'vec3';
  return name==='base'?'vec2':'float';
 }
 if(source.includes('let s = awPour()')) {
  if(name==='s')return 'vec4';
  if(name==='wet'||name==='glow')return 'vec3';
 }
 if(source.includes('let gt = g - n0') && (name==='g'||name==='gt'))return 'vec3';
}
function local(name,expr,source){
 const water=waterLocal(name,expr,source);
 if(water)return water;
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
 .replace(/uniform (\w+): array<(vec4), (\d+)>;/g,'uniform $2 $1[$3];')
 .replaceAll('i32(', 'int(').replaceAll('dpdx(', 'dFdx(').replaceAll('dpdy(', 'dFdy(')
 .replaceAll('output.color','gl_FragColor')
 .replace(/var (\w+): texture_2d<float>;/g,'uniform sampler2D $1;')
 .replace(/var \w+: sampler;/g,'')
 .replace(/textureSampleLevel\((\w+),\s*\w+Sampler,/g,'textureLod($1,')
 .replace(/struct AwBoils \{([^}]+)\}/g,(_,body)=>'struct AwBoils {'+body.replace(/(\w+): (\w+),/g,'$2 $1;')+'};')
 .replaceAll('best: ptr<function, vec4>','inout vec4 best').replace(/[*&]best\b/g,'best')
 .replace(/fn (\w+)\(([^)]*)\)(?: -> (\w+))?/g,(_,f,args,t)=>(t??'void')+' '+f+'('+args.replace(/(\w+): (\w+)/g,'$2 $1')+')')
 .replace(/\b(uniform|varying|attribute|var(?:<private>)?|const) (\w+)\s*:\s*(\w+)/g,(_,kind,n,t)=>(kind.startsWith('var')?'':kind+' ')+t+' '+n)
 .replaceAll('uniform.','').replaceAll('output.position','gl_Position').replaceAll('output.','')
 .replaceAll('inverseSqrt','inversesqrt').replaceAll('atan2','atan')
 .replace(/\b(let|var)\s+(\w+)\s*=\s*([^;#]+)/g,(_,kind,n,expr)=>local(n,expr.trim(),s)+' '+n+' = '+expr)
 .replaceAll('select(','awSelect(')
 // The spring tree's leaf mask sits in litUserMainEndVS, where no awSelect is declared (14 Dec, as greybox page/main.ts does).
 .replace('awSelect(0.0, 1.0, vertex_texCoord0.x > 0.50 && vertex_texCoord0.x < 0.989)','((vertex_texCoord0.x > 0.50 && vertex_texCoord0.x < 0.989) ? 1.0 : 0.0)');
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
 // Most water pieces share the same shader text. Translate it once per visit.
 const translated=new Map();
 for(const mat of unique){
  const src=mat.getShaderChunks('wgsl'),dst=mat.getShaderChunks('glsl');
  for(const key of ['transformInstancingVS','litUserDeclarationVS','litUserCodeVS','litUserMainEndVS','litUserDeclarationPS','awWaterPS','awWaterPlusPS','outputAlphaPS','awSprayPS','normalMapPS','opacityPS','diffusePS','emissivePS','fogPS','combinePS']){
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
   }else{
    if(!translated.has(s))translated.set(s,convert(s));
    result=translated.get(s);
   }
   if(key==='litUserCodeVS'||key==='fogPS'||key==='awWaterPlusPS'||key==='awWaterPS'||key==='awSprayPS')result='#ifndef AW_SELECT_DEFINED\n#define AW_SELECT_DEFINED\n'+selects+'#endif\n'+result;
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
