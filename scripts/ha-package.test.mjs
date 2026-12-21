import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

async function discoverApps(directory, relative = '') {
  const configs = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'rootfs') continue;
    const name = path.posix.join(relative, entry.name);
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) configs.push(...await discoverApps(file, name));
    else if (entry.name.startsWith('config.') && ['.json', '.yaml', '.yml'].includes(path.extname(entry.name))) configs.push(name);
  }
  return configs;
}

async function repositoryApps() {
  return (await Promise.all(['home-assistant', 'familie_dashboard'].map(async directory =>
    (await discoverApps(path.join(root, directory), directory))
  ))).flat().sort();
}

test('Home Assistant discovers one complete app and no build template', async () => {
  // Supervisor searches recursively for config.* with a JSON/YAML suffix.
  assert.deepEqual(await repositoryApps(), ['familie_dashboard/config.yaml']);
});

test('every discovered Docker build context contains its COPY sources', async () => {
  for (const manifest of await repositoryApps()) {
    const directory = path.dirname(path.join(root, manifest));
    const dockerfile = await readFile(path.join(directory, 'Dockerfile'), 'utf8');
    const copies = dockerfile.split(/\r?\n/).filter(line => /^COPY\s/.test(line));
    assert.ok(copies.length > 0);
    for (const copy of copies) {
      const sources = copy.trim().split(/\s+/).slice(1, -1);
      for (const source of sources) {
        assert.ok(!source.startsWith('--'), 'Update context validation for Docker COPY options');
        assert.ok(!path.isAbsolute(source) && !source.split('/').includes('..'));
        await assert.doesNotReject(stat(path.join(directory, source)), `${manifest}: missing COPY source ${source}`);
      }
    }
    for (const required of ['dist/index.html', 'scripts/start-addon.mjs', 'package.json', 'package-lock.json']) {
      assert.ok((await stat(path.join(directory, required))).isFile(), required);
    }
  }
});

test('future add-on packages include the shared settings server and its schema dependency', async () => {
  const packager = await readFile(path.join(root,'scripts/package-ha.mjs'),'utf8');
  const dockerfile = await readFile(path.join(root,'home-assistant/familie_dashboard/Dockerfile'),'utf8');
  for (const file of ['scripts/app-settings-api.mjs','mockups/klar-varianten/assets/data/app-settings-schema.js','scripts/organizer-api.mjs','mockups/klar-varianten/assets/data/organizer-schema.js']) {
    await assert.doesNotReject(stat(path.join(root,file)));
    assert.ok(packager.includes(path.posix.basename(file)),file);
  }
  assert.match(dockerfile,/COPY mockups\/klar-varianten\/assets\/data\/app-settings-schema\.js/);
  assert.match(dockerfile,/COPY mockups\/klar-varianten\/assets\/data\/organizer-schema\.js/);
  assert.match(dockerfile,/COPY scripts/);
  for (const file of ['subject-colors.js','subjects.js','calendar-colors.js','webuntis-notice-settings.js','waste-schema.js']) {
    assert.ok(packager.includes(`mockups/klar-varianten/assets/data/${file}`));
    assert.ok(dockerfile.includes(`COPY mockups/klar-varianten/assets/data/${file} `));
  }
  for (const file of ['webuntis-monitor.mjs','webuntis-changes.mjs','waste-api.mjs','waste-providers.mjs','waste-calendar.mjs','icloud-waste-calendar.mjs','photo-notifications.mjs']) assert.ok(packager.includes(file));
  assert.match(await readFile(path.join(root,'home-assistant/familie_dashboard/config.yaml.template'),'utf8'),/map:\s*\n\s*- media:ro/);
});
