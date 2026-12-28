// Keep browser workloads serial and report every failing suite.
import { spawnSync } from 'node:child_process';

const failed = [];
for (const name of ['check-release','check-geometry','check-span','check-solver',
  'check-mode','check-trace','ducts','check-cfd','check-3d','verify','verify-idle']) {
  console.log('\nRunning',name);
  const result = spawnSync(process.execPath,['scripts/'+name+'.mjs'],{stdio:'inherit'});
  if (result.status !== 0) failed.push(name);
}
if (failed.length) {
  console.error('Failed suites',failed);
  process.exitCode = 1;
}
