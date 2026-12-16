import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, unlink, rmdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadServerEnvironment } from './server-secrets.mjs';

const testRoot = fileURLToPath(new URL('../.local/',import.meta.url));
async function fixture(runTest) {
  await mkdir(testRoot,{recursive:true});
  const directory = await mkdtemp(join(testRoot,'secret-test-'));
  try { await runTest(directory); }
  finally {
    for (const name of ['local.env','default.env']) await unlink(join(directory,name)).catch(error=>{if(error.code !== 'ENOENT')throw error;});
    await rmdir(directory);
  }
}

test('Server env files use project-local precedence without overriding process variables',async()=>{
  const key = 'FAMILY_SECRET_TEST_ONLY', previous = process.env[key];
  try {
    delete process.env[key];
    await fixture(async directory=>{
      const local = join(directory,'local.env'), fallback = join(directory,'default.env');
      await writeFile(local,`${key}="local-value"\n`);await writeFile(fallback,`${key}=fallback-value\n`);
      loadServerEnvironment([local,fallback]);assert.equal(process.env[key],'local-value');
      process.env[key]='terminal-value';loadServerEnvironment([fallback]);assert.equal(process.env[key],'terminal-value');
      loadServerEnvironment([join(directory,'missing.env')]);
    });
  } finally { if(previous === undefined)delete process.env[key];else process.env[key]=previous; }
});
