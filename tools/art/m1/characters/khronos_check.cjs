// Cross-check with the Khronos glTF-Validator (the gltf-validator package already in aetherwild/node_modules).
// Usage: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node khronos_check.cjs OUT.json FILE.glb [FILE.glb ...]
// Writes one summary per file (errors, warnings, infos, hints, the first messages) to OUT.json and prints a line each.
// It reads only the files named; a GLB that points at outside files would have them reported as missing.
const fs = require("fs");
const path = require("path");
const validator = require(path.join(__dirname, "..", "..", "..", "..", "node_modules", "gltf-validator"));

async function main() {
  const [out, ...files] = process.argv.slice(2);
  const results = [];
  let bad = 0;
  for (const f of files) {
    const data = new Uint8Array(fs.readFileSync(f));
    const report = await validator.validateBytes(data, {
      uri: path.basename(f),
      maxIssues: 0,
      externalResourceFunction: (uri) => Promise.reject(new Error("outside file not read: " + uri)),
    });
    const is = report.issues;
    const byCode = {};
    for (const m of is.messages) byCode[m.code] = (byCode[m.code] || 0) + 1;
    results.push({
      file: f,
      validatorVersion: report.validatorVersion,
      errors: is.numErrors,
      warnings: is.numWarnings,
      infos: is.numInfos,
      hints: is.numHints,
      codes: byCode,
      first: is.messages.slice(0, 12).map((m) => `${["error", "warning", "info", "hint"][m.severity]} ${m.code} ${m.pointer || ""}: ${m.message}`),
      info: report.info ? { animationCount: report.info.animationCount, totalTriangleCount: report.info.totalTriangleCount, maxInfluences: report.info.maxInfluences } : null,
    });
    if (is.numErrors) bad++;
    console.log(`${is.numErrors ? "ERRORS" : "OK"} ${path.basename(f)}: ${is.numErrors} errors, ${is.numWarnings} warnings, ${is.numInfos} infos, ${is.numHints} hints ${JSON.stringify(byCode)}`);
  }
  fs.writeFileSync(out, JSON.stringify(results, null, 1));
  process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
