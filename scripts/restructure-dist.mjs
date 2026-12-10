#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const distDir = path.join(root, 'dist', 'actionstack');
const fesmDir = path.join(distDir, 'fesm2022');
const typesDir = path.join(distDir, 'types');

/**
 * Every build entry gets its own folder with index.js, index.d.ts, and a
 * package.json that lists only the external packages that entry needs.
 *
 * `key` is the public subpath (without "./"); `dir` is the folder under
 * dist/actionstack. The flat ng-packagr bundles in fesm2022/ and types/ are
 * moved into these folders after the Angular build.
 */
export const entries = [
  {
    key: 'core',
    dir: '',
    bundle: 'epikodelabs-actionstack.mjs',
    types: 'epikodelabs-actionstack.d.ts',
  },
  {
    key: 'angular',
    dir: 'angular',
    bundle: 'epikodelabs-actionstack-angular.mjs',
    types: 'epikodelabs-actionstack-angular.d.ts',
    peerDependencies: {
      '@angular/core': '>=16.0.0',
    },
  },
  {
    key: 'persistence',
    dir: 'persistence',
    bundle: 'epikodelabs-actionstack-persistence.mjs',
    types: 'epikodelabs-actionstack-persistence.d.ts',
  },
  {
    key: 'tools',
    dir: 'tools',
    bundle: 'epikodelabs-actionstack-tools.mjs',
    types: 'epikodelabs-actionstack-tools.d.ts',
  },
];

const coreEntry = entries.find((entry) => entry.key === 'core');

if (!coreEntry) {
  throw new Error('The core entry is missing from the package layout.');
}

/**
 * The published layout follows the entry points that exist on the checked-out
 * commit. The core entry is always present; secondary entries ship only when
 * their ng-package.json exists, so the release pipeline also works before a
 * new entry point has landed on the default branch.
 */
export function resolveEntries() {
  return entries.filter((entry) => {
    if (entry.key === 'core') {
      return true;
    }

    return existsSync(
      path.join(
        root,
        'projects',
        'libraries',
        'actionstack',
        entry.dir,
        'ng-package.json',
      ),
    );
  });
}

function entryPath(entry, file) {
  return entry.dir ? `./${entry.dir}/${file}` : `./${file}`;
}

function entryExport(entry) {
  return {
    types: entryPath(entry, 'index.d.ts'),
    default: entryPath(entry, 'index.js'),
  };
}

function entryExports() {
  return {
    '.': { types: './index.d.ts', default: './index.js' },
    './package.json': './package.json',
  };
}

function entryManifest(entry, version) {
  const manifest = {
    private: true,
    version,
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    typings: './index.d.ts',
    exports: entryExports(),
  };

  if (entry.dependencies && Object.keys(entry.dependencies).length > 0) {
    manifest.dependencies = entry.dependencies;
  }

  if (entry.peerDependencies && Object.keys(entry.peerDependencies).length > 0) {
    manifest.peerDependencies = entry.peerDependencies;
  }

  return manifest;
}

function rewriteSourceMappingUrl(content, hasMap) {
  const cleaned = content.replace(/\n?\/\/# sourceMappingURL=.*$/g, '');
  return hasMap ? `${cleaned}\n//# sourceMappingURL=index.js.map` : cleaned;
}

function relocateSources(map, fromDir, toDir) {
  map.file = 'index.js';

  if (Array.isArray(map.sources)) {
    map.sources = map.sources.map((source) => {
      if (
        typeof source !== 'string' ||
        source.startsWith('data:') ||
        path.isAbsolute(source)
      ) {
        return source;
      }

      const absolute = path.resolve(fromDir, source);
      return path.relative(toDir, absolute).split(path.sep).join('/');
    });
  }

  return map;
}

async function moveEntry(entry) {
  const targetDir = entry.dir ? path.join(distDir, entry.dir) : distDir;
  const bundleSource = path.join(fesmDir, entry.bundle);
  const mapSource = `${bundleSource}.map`;
  const bundleTarget = path.join(targetDir, 'index.js');
  const mapTarget = path.join(targetDir, 'index.js.map');

  await mkdir(targetDir, { recursive: true });

  if (existsSync(bundleSource)) {
    const hasMap = existsSync(mapSource);
    const source = await readFile(bundleSource, 'utf8');
    await writeFile(bundleTarget, rewriteSourceMappingUrl(source, hasMap));
    await rm(bundleSource, { force: true });

    if (hasMap) {
      const map = JSON.parse(await readFile(mapSource, 'utf8'));
      await writeFile(
        mapTarget,
        `${JSON.stringify(relocateSources(map, fesmDir, targetDir))}\n`,
      );
      await rm(mapSource, { force: true });
    }
  } else if (!existsSync(bundleTarget)) {
    throw new Error(
      `Missing build output for ${entry.key}: ${path.relative(root, bundleSource)} or ${path.relative(root, bundleTarget)}.`,
    );
  }

  const typesSource = path.join(typesDir, entry.types);
  const typesMapSource = `${typesSource}.map`;
  const typesTarget = path.join(targetDir, 'index.d.ts');
  const typesMapTarget = path.join(targetDir, 'index.d.ts.map');

  if (existsSync(typesSource)) {
    const hasMap = existsSync(typesMapSource);
    const source = await readFile(typesSource, 'utf8');
    const cleaned = source.replace(/\n?\/\/# sourceMappingURL=.*$/g, '');
    await writeFile(
      typesTarget,
      hasMap ? `${cleaned}\n//# sourceMappingURL=index.d.ts.map` : cleaned,
    );
    await rm(typesSource, { force: true });

    if (hasMap) {
      const map = JSON.parse(await readFile(typesMapSource, 'utf8'));
      map.file = 'index.d.ts';
      await writeFile(typesMapTarget, `${JSON.stringify(map)}\n`);
      await rm(typesMapSource, { force: true });
    }
  } else if (!existsSync(typesTarget)) {
    throw new Error(
      `Missing type output for ${entry.key}: ${path.relative(root, typesSource)} or ${path.relative(root, typesTarget)}.`,
    );
  }
}

async function assertNoUnexpectedFiles(dir, label) {
  if (!existsSync(dir)) {
    return;
  }

  const files = await readdir(dir);

  if (files.length > 0) {
    throw new Error(
      `Unexpected files left in ${label}: ${files.join(', ')}. Add them to the entry mapping.`,
    );
  }
}

function rootExports(activeEntries) {
  const exportsMap = {
    './package.json': './package.json',
    '.': entryExport(coreEntry),
  };

  for (const entry of activeEntries) {
    if (entry.key === 'core') {
      continue;
    }

    exportsMap[`./${entry.key}`] = entryExport(entry);
    exportsMap[`./${entry.key}/package.json`] = `./${entry.dir}/package.json`;
  }

  return exportsMap;
}

function rootTopLevelDirs(activeEntries) {
  return [
    ...new Set(
      activeEntries
        .filter((entry) => entry.dir)
        .map((entry) => entry.dir.split('/')[0]),
    ),
  ];
}

async function updateRootManifest(activeEntries) {
  const manifestPath = path.join(distDir, 'package.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

  manifest.main = './index.js';
  manifest.module = './index.js';
  manifest.types = './index.d.ts';
  manifest.typings = './index.d.ts';
  manifest.files = [
    'index.js',
    'index.d.ts',
    'index.js.map',
    'index.d.ts.map',
    ...rootTopLevelDirs(activeEntries).map((dir) => `${dir}/`),
    'CHANGELOG.md',
  ];
  manifest.sideEffects = false;
  manifest.exports = rootExports(activeEntries);

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

export async function restructureDist() {
  const rootManifestPath = path.join(distDir, 'package.json');

  if (!existsSync(rootManifestPath)) {
    throw new Error(
      'dist/actionstack/package.json is missing. Run the Angular package build first.',
    );
  }

  const rootManifest = JSON.parse(await readFile(rootManifestPath, 'utf8'));
  const activeEntries = resolveEntries();

  for (const entry of activeEntries) {
    await moveEntry(entry);

    if (entry.dir) {
      await writeFile(
        path.join(distDir, entry.dir, 'package.json'),
        `${JSON.stringify(entryManifest(entry, rootManifest.version), null, 2)}\n`,
      );
    }
  }

  await assertNoUnexpectedFiles(fesmDir, 'dist/actionstack/fesm2022');
  await assertNoUnexpectedFiles(typesDir, 'dist/actionstack/types');
  await rm(fesmDir, { recursive: true, force: true });
  await rm(typesDir, { recursive: true, force: true });

  await updateRootManifest(activeEntries);

  console.log(
    `Restructured package: ${activeEntries.length} entries with per-entry folders and manifests.`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await restructureDist();
}
