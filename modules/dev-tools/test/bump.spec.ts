import {afterEach, expect, test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const bumpScript = fileURLToPath(new URL('../scripts/bump.js', import.meta.url));
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, {recursive: true, force: true});
  }
});

const MANIFEST = '{"dependencies":{"example-pkg":"^1.0.0"}}\n';

/** A project with manifests at the root and in a module, and installed copies in node_modules. */
function setup() {
  const cwd = mkdtempSync(join(tmpdir(), 'ocular-bump-'));
  directories.push(cwd);
  const manifests = [
    'package.json',
    'modules/example/package.json',
    'node_modules/dep/package.json',
    'modules/example/node_modules/dep/package.json'
  ];
  for (const manifest of manifests) {
    mkdirSync(dirname(join(cwd, manifest)), {recursive: true});
    writeFileSync(join(cwd, manifest), MANIFEST);
  }

  // `ocular-bump` asks npm which packages match the name; answer without the network.
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  const npm = join(bin, 'npm');
  writeFileSync(npm, `#!/bin/sh\necho '[{"name":"example-pkg"}]'\n`);
  chmodSync(npm, 0o755);

  return {cwd, bin};
}

test('ocular-bump rewrites project manifests and skips node_modules', () => {
  const {cwd, bin} = setup();

  execFileSync(process.execPath, [bumpScript, 'example-pkg=2.0.0'], {
    cwd,
    env: {...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`},
    encoding: 'utf8'
  });

  const read = (manifest: string) =>
    JSON.parse(readFileSync(join(cwd, manifest), 'utf8')).dependencies['example-pkg'];
  expect(read('package.json')).toBe('^2.0.0');
  expect(read('modules/example/package.json')).toBe('^2.0.0');
  expect(read('node_modules/dep/package.json')).toBe('^1.0.0');
  expect(read('modules/example/node_modules/dep/package.json')).toBe('^1.0.0');
});
