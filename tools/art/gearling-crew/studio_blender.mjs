// The exporter uses Blender's application path both to discover studio HDRIs and to
// start Blender. Keep its resource lookup, and launch its background jobs via the studio wrapper.
import childProcess from 'node:child_process';
import { MeshoptEncoder } from 'meshoptimizer';
import { syncBuiltinESMExports } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

const execFile = childProcess.execFile;
childProcess.execFile = function (executable, args, options, callback) {
  if (executable !== '/Applications/Blender.app/Contents/MacOS/Blender') return execFile(executable, args, options, callback);
  if (!args.includes('-b')) throw new Error('Studio Blender jobs must run in the background');
  return execFile(join(homedir(),'Code/nerdy-games/.blender-studio/blender.sh'),
    ['-b','--disable-autoexec','--offline-mode',...args.filter(a=>a!=='-b' && a!=='--factory-startup')],options,callback);
};
syncBuiltinESMExports();

// glTF Transform's FILTER encoder requests 12-bit mantissas for translation and
// scale. Gearling linkages use millimetre offsets alongside longer travel.
// Retain 18 bits on VEC3 animation outputs so the compressed pose stays within
// the clip writer's 0.1 mm allowance even on the longest of this crew's tracks.
const originalExp = MeshoptEncoder.encodeFilterExp;
MeshoptEncoder.encodeFilterExp = function (source, count, stride, bits, mode) {
  const precision = stride === 12 ? Math.max(18, bits) : bits;
  return originalExp.call(this, source, count, stride, precision, mode);
};
