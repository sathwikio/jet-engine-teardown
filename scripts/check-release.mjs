// Run after npm ci and npm run build, from the project root.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { testPreview } from './test-preview.mjs';

const lock = JSON.parse(readFileSync('package-lock.json'));
const notices = readFileSync('public/CFD-LICENSES.txt','utf8');
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev) continue;
  const name = path.split('node_modules/').at(-1);
  const license = readFileSync(path+'/LICENSE','utf8').trimEnd();
  assert(notices.includes(name+' '+pkg.version+'\n'+license), 'Check notice for '+name);
}

// Check all tracked files, independently of file extension.
const tracked = execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
function checkAsset(file) {
  assert(!/(^|\/)reference\.png$/i.test(file), 'Reference artwork path present: '+file);
  return readFileSync(file);
}
tracked.forEach(checkAsset);

const {base,close} = await testPreview();
try {
  const files = readdirSync('dist',{recursive:true,withFileTypes:true}).filter(f=>f.isFile());
  for (const file of files) {
    const path = file.parentPath+'/'+file.name;
    const response = await fetch(base+path.slice('dist'.length));
    assert.equal(response.status,200,path);
    assert(Buffer.from(await response.arrayBuffer()).equals(checkAsset(path)),path);
  }
  for (const file of readdirSync('public')) {
    assert(readFileSync('public/'+file).equals(readFileSync('dist/'+file)),file);
  }
  for (const file of ['LICENSE', 'NOTICE']) {
    assert(readFileSync(file).equals(readFileSync('public/'+file+'.txt')), file+' out of sync with public copy');
  }
  console.log('Verified runtime notices,',tracked.length,'tracked files and',files.length,'served files');
} finally {
  await close();
}
