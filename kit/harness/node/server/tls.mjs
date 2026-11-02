// The mkcert certificate the build and tabs servers use (kit/m1-roost.yaml measurement.server; DESIGN.md
// §2 and §12, m1 certs). Certificates and keys live outside the repo, in H/certs.
import { execFile } from 'node:child_process';
import { chmod, mkdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const CERT_FILE = 'localhost.pem';
export const KEY_FILE = 'localhost-key.pem';
export const CERT_NAMES = ['localhost', '127.0.0.1', '::1'];

export async function loadCert(certDir) {
  const certPath = join(certDir, CERT_FILE);
  const keyPath = join(certDir, KEY_FILE);
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    throw new Error(`no certificate in ${certDir}: run "m1 certs --dir ${certDir}" first`);
  }
  const [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);
  return { cert, key };
}

// Runs mkcert with the root it already has (no -install: the user installed mkcert's root on this Mac on
// 2026-10-26, and nothing here changes a trust setting).
export async function makeCerts({ dir, mkcert }) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const certPath = join(dir, CERT_FILE);
  const keyPath = join(dir, KEY_FILE);
  const { stdout, stderr } = await run(mkcert, ['-cert-file', certPath, '-key-file', keyPath, ...CERT_NAMES], {
    timeout: 60_000,
  });
  await chmod(keyPath, 0o600);
  const s = await stat(certPath);
  return { certPath, keyPath, bytes: s.size, output: `${stdout}${stderr}`.trim() };
}
