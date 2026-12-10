#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restructureDist } from './restructure-dist.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npmIgnorePath = path.join(root, 'dist', 'actionstack', '.npmignore');

try {
  await fs.unlink(npmIgnorePath);
} catch (error) {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    error.code === 'ENOENT'
  ) {
    // Nothing to remove; continue with the package restructure below.
  } else {
    throw error;
  }
}

await restructureDist();

console.log('Finalized dist/actionstack for packaging.');
