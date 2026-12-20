#!/usr/bin/env node
/**
 * Deterministic backend test runner (P0-02).
 *
 * Splits ALL `functions/tests/*.test.js` files into:
 *   - `--suite unit`: Pure Node & Mocha suites that require NO Firebase Emulators
 *   - `--suite emulator`: Rules / Auth / Firestore / Storage / RTDB emulator suites
 *
 * Never removes, renames, or silently skips test files.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TESTS_DIR = path.resolve(__dirname, '../tests');
const EMU_REGEX = /@firebase\/rules-unit-testing|initializeTestEnvironment|FIRESTORE_EMULATOR_HOST|FIREBASE_AUTH_EMULATOR_HOST|FIREBASE_STORAGE_EMULATOR_HOST|127\.0\.0\.1:(8080|9099|9199)|localhost:(8080|9099|9199)/;
const MOCHA_REGEX = /\bdescribe\s*\(/;

function parseArgs(argv) {
  const idx = argv.indexOf('--suite');
  const suite = idx >= 0 ? argv[idx + 1] : '';
  const listOnly = argv.includes('--list');
  return { suite, listOnly };
}

function discoverTests() {
  const files = fs
    .readdirSync(TESTS_DIR)
    .filter((f) => f.endsWith('.test.js'))
    .sort();

  const unitNode = [];
  const unitMocha = [];
  const emulator = [];

  for (const file of files) {
    const src = fs.readFileSync(path.join(TESTS_DIR, file), 'utf8');
    if (EMU_REGEX.test(src)) {
      emulator.push(file);
    } else if (MOCHA_REGEX.test(src)) {
      unitMocha.push(file);
    } else {
      unitNode.push(file);
    }
  }

  return { total: files.length, unitNode, unitMocha, emulator };
}

function runCommand(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    timeout: 60000,
    shell: false,
  });
  return result;
}

function main() {
  const { suite, listOnly } = parseArgs(process.argv.slice(2));
  if (suite !== 'unit' && suite !== 'emulator') {
    console.error('Usage: node scripts/runTests.js --suite <unit|emulator> [--list]');
    process.exit(2);
  }

  const { total, unitNode, unitMocha, emulator } = discoverTests();
  const functionsRoot = path.resolve(__dirname, '..');

  console.log(
    `[runTests] Discovered ${total} *.test.js files (${unitNode.length} node unit, ${unitMocha.length} mocha unit, ${emulator.length} emulator)`,
  );

  if (listOnly) {
    const target = suite === 'unit' ? [...unitNode, ...unitMocha] : emulator;
    target.forEach((f) => console.log(`  - ${f}`));
    process.exit(0);
  }

  if (suite === 'emulator') {
    const hasEmulatorEnv = Boolean(
      process.env.FIRESTORE_EMULATOR_HOST ||
        process.env.FIREBASE_AUTH_EMULATOR_HOST ||
        process.env.FIREBASE_STORAGE_EMULATOR_HOST,
    );
    if (!hasEmulatorEnv) {
      console.error(
        '[runTests] Firebase Emulator environment variables are not set.\n' +
          'Run emulator suites with:\n' +
          '  firebase emulators:exec --only firestore,auth,storage,database "npm run test:emulator"',
      );
      process.exit(1);
    }

    const mochaBin = require.resolve('mocha/bin/mocha.js');
    const passed = [];
    const failed = [];
    for (const file of emulator) {
      const src = fs.readFileSync(path.join(TESTS_DIR, file), 'utf8');
      const isMocha = MOCHA_REGEX.test(src);
      const args = isMocha ? [mochaBin, path.join('tests', file)] : [path.join('tests', file)];
      const res = runCommand(process.execPath, args, functionsRoot);
      if (res.status === 0) {
        passed.push(file);
        console.log(`PASS [emulator${isMocha ? ':mocha' : ''}]: ${file}`);
      } else {
        failed.push({ file, status: res.status, stderr: (res.stderr || res.stdout || '').trim().slice(0, 400) });
        console.error(`FAIL [emulator${isMocha ? ':mocha' : ''}]: ${file} (exit ${res.status})`);
      }
    }
    console.log(`\n[runTests] Emulator summary: ${passed.length} passed, ${failed.length} failed (total ${emulator.length}).`);
    if (failed.length > 0) {
      console.error('Failed emulator suites:');
      failed.forEach((f) => console.error(`  - ${f.file}: ${f.stderr.replace(/\n/g, ' | ')}`));
      process.exit(1);
    }
    return;
  }

  // Unit suite: standalone Node + Mocha suites
  const passed = [];
  const failed = [];

  for (const file of unitNode) {
    const res = runCommand(process.execPath, [path.join('tests', file)], functionsRoot);
    if (res.status === 0) {
      passed.push(file);
      console.log(`PASS [node]: ${file}`);
    } else {
      failed.push({ file, status: res.status, summary: (res.stderr || res.stdout || '').trim().split('\n').slice(-4).join(' | ') });
      console.error(`FAIL [node]: ${file} (exit ${res.status})`);
    }
  }

  const mochaBin = require.resolve('mocha/bin/mocha.js');
  for (const file of unitMocha) {
    const res = runCommand(process.execPath, [mochaBin, path.join('tests', file)], functionsRoot);
    if (res.status === 0) {
      passed.push(file);
      console.log(`PASS [mocha]: ${file}`);
    } else {
      failed.push({ file, status: res.status, summary: (res.stderr || res.stdout || '').trim().split('\n').slice(-4).join(' | ') });
      console.error(`FAIL [mocha]: ${file} (exit ${res.status})`);
    }
  }

  console.log(`\n[runTests] Unit summary: ${passed.length} passed, ${failed.length} failed (total ${unitNode.length + unitMocha.length}).`);
  if (failed.length > 0) {
    console.error('Failed unit suites:');
    failed.forEach((f) => console.error(`  - ${f.file}: ${f.summary}`));
    process.exit(1);
  }
}

main();
