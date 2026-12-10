#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// TypeDoc 0.28.20 calls Minimatch#matchOne() while deciding whether to
// recurse into a directory. minimatch 11 removed that method, but TypeDoc's
// only other use of the instance (`match`) still works. Replace the removed
// call with conservative recursion: descend into every directory except
// node_modules, then let `matches()` filter files. This runs before TypeDoc and
// is limited to the pinned TypeDoc copy in node_modules.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const typedocPackagePath = path.join(root, 'node_modules', 'typedoc', 'package.json');
const nodeUtilsPath = path.join(root, 'node_modules', 'typedoc', 'dist', 'node-utils.js');

const requireFromTypedoc = createRequire(typedocPackagePath);
const minimatchVersion = requireFromTypedoc('minimatch/package.json').version;

if (Number.parseInt(minimatchVersion, 10) < 11) {
  console.log(
    `TypeDoc uses minimatch ${minimatchVersion}; no compatibility patch needed.`,
  );
  process.exit(0);
}

const source = await readFile(nodeUtilsPath, 'utf8');
const matchOneCall =
  /return mini\.set\.some\(\(row\) => mini\.matchOne\(\s*childPath,\s*row,\s*\/\* partial \*\/\s*true\s*\)\);/;

if (!matchOneCall.test(source)) {
  if (!source.includes('mini.matchOne')) {
    console.log('TypeDoc minimatch compatibility patch already applied.');
    process.exit(0);
  }

  console.error(
    `error: unsupported TypeDoc layout in ${path.relative(root, nodeUtilsPath)}; cannot apply the minimatch ${minimatchVersion} compatibility patch.`,
  );
  process.exit(1);
}

await writeFile(nodeUtilsPath, source.replace(matchOneCall, 'return true;'));
console.log(
  `Patched TypeDoc for minimatch ${minimatchVersion} (removed Minimatch#matchOne).`,
);
