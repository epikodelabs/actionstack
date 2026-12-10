import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

const testifyEntry = require.resolve('@epikodelabs/testify');
const requireFromTestify = createRequire(testifyEntry);

// Playwright does not export "./cli.js", but it does export "./package.json".
// Resolve the package from Testify's dependency context, then use Playwright's
// declared bin entry as a filesystem path. This works whether npm hoists
// Playwright to the workspace root or nests it under Testify.
const playwrightPackagePath =
  requireFromTestify.resolve('playwright/package.json');

const playwrightPackage = JSON.parse(
  readFileSync(playwrightPackagePath, 'utf8'),
);

const playwrightBin =
  typeof playwrightPackage.bin === 'string'
    ? playwrightPackage.bin
    : playwrightPackage.bin?.playwright;

if (!playwrightBin) {
  throw new Error(
    'Unable to locate the Playwright CLI from playwright/package.json',
  );
}

const playwrightCli = path.resolve(
  path.dirname(playwrightPackagePath),
  playwrightBin,
);

const browsers =
  process.argv.length > 2
    ? process.argv.slice(2)
    : ['chromium'];

function install(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [playwrightCli, ...args], {
      stdio: 'inherit',
    });

    child.on('error', (error) => {
      console.error(error);
      resolve(1);
    });

    child.on('exit', (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal);
        resolve(1);
        return;
      }

      resolve(code ?? 1);
    });
  });
}

let exitCode = await install(['install', '--with-deps', ...browsers]);

if (exitCode !== 0) {
  // Newer Ubuntu runner images occasionally lack the font packages that
  // `--with-deps` asks apt for. The browser binaries themselves do not need
  // them, so retry without the system dependency step before failing CI.
  console.warn(
    'Playwright could not install system dependencies; retrying without --with-deps.',
  );
  exitCode = await install(['install', ...browsers]);
}

process.exitCode = exitCode;
