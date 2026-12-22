#!/usr/bin/env node
/**
 * SUFFAH — Self-Hosted Roman Urdu Quran Bundle Validator
 *
 * Validates an owner-supplied, licensed Roman Urdu Quran JSON bundle before
 * copying to `web/data/quran/roman/{1..114}.json` and deploying Firebase Hosting.
 *
 * Expected per-surah schema (matches `frontend/lib/quranApi.ts`):
 *   - Either `string[]`
 *   - Or `{ "romans": string[] }`
 *
 * Usage:
 *   node scripts/validate_roman_quran_bundle.js [directory]
 * Default directory: `web/data/quran/roman`
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Canonical ayah counts for Surahs 1..114 (Hafs / Madani Mushaf)
const SURAH_AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109,
  123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60,
  34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45,
  60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44,
  28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20,
  15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3,
  5, 4, 5, 6,
];

function validateBundle(targetDir) {
  const errors = [];
  const warnings = [];
  let validSurahs = 0;
  let totalAyahs = 0;

  if (!fs.existsSync(targetDir)) {
    return {
      ok: false,
      targetDir,
      validSurahs: 0,
      totalAyahs: 0,
      errors: [`Directory not found: ${targetDir}`],
      warnings,
    };
  }

  for (let surah = 1; surah <= 114; surah += 1) {
    const filePath = path.join(targetDir, `${surah}.json`);
    if (!fs.existsSync(filePath)) {
      errors.push(`Missing file: ${surah}.json`);
      continue;
    }

    let parsed;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      parsed = JSON.parse(raw);
    } catch (err) {
      errors.push(`Invalid JSON in ${surah}.json: ${err.message}`);
      continue;
    }

    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray(parsed.romans)
        ? parsed.romans
        : null;

    if (!list) {
      errors.push(`${surah}.json must be a string[] array or { "romans": string[] } object.`);
      continue;
    }

    const expectedCount = SURAH_AYAH_COUNTS[surah - 1];
    if (list.length !== expectedCount) {
      errors.push(`${surah}.json has ${list.length} entries; expected ${expectedCount}.`);
    }

    let badEntry = false;
    for (let idx = 0; idx < list.length; idx += 1) {
      const item = list[idx];
      if (typeof item !== 'string' || item.trim().length === 0) {
        errors.push(`${surah}.json entry [${idx}] is empty or not a string.`);
        badEntry = true;
        break;
      }
      if (/<[a-z][\s\S]*>/i.test(item)) {
        warnings.push(`${surah}.json entry [${idx}] appears to contain HTML markup.`);
      }
    }

    if (!badEntry && list.length === expectedCount) {
      validSurahs += 1;
      totalAyahs += list.length;
    }
  }

  return {
    ok: errors.length === 0 && validSurahs === 114,
    targetDir,
    validSurahs,
    totalAyahs,
    errors,
    warnings,
  };
}

if (require.main === module) {
  const dirArg = process.argv[2] || path.resolve(__dirname, '../web/data/quran/roman');
  const result = validateBundle(path.resolve(dirArg));
  console.log(`[validate_roman_quran_bundle] dir=${result.targetDir}`);
  console.log(`[validate_roman_quran_bundle] validSurahs=${result.validSurahs}/114 totalAyahs=${result.totalAyahs}`);
  if (result.warnings.length > 0) {
    console.warn(`[validate_roman_quran_bundle] warnings (${result.warnings.length}):`);
    result.warnings.slice(0, 10).forEach((w) => console.warn(`  - ${w}`));
  }
  if (!result.ok) {
    console.error(`[validate_roman_quran_bundle] FAILED (${result.errors.length} error(s)):`);
    result.errors.slice(0, 20).forEach((e) => console.error(`  - ${e}`));
    if (result.errors.length > 20) {
      console.error(`  ...and ${result.errors.length - 20} more.`);
    }
    process.exit(1);
  }
  console.log('[validate_roman_quran_bundle] PASS — ready to deploy to Firebase Hosting.');
}

module.exports = { SURAH_AYAH_COUNTS, validateBundle };
