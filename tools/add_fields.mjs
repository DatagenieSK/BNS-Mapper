/**
 * Migration script: adds "punishment", "classification", and "related" fields as null
 * to every existing entry across all chapter JSON files without touching other data.
 *
 * Usage: node tools/add_fields.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');
const chaptersIndexPath = path.join(rootDir, 'data', 'chapters.json');
const chaptersDir = path.join(rootDir, 'data', 'chapters');

function migrate() {
  if (!fs.existsSync(chaptersIndexPath)) {
    console.error(`chapters.json not found at ${chaptersIndexPath}`);
    process.exit(1);
  }

  const chaptersIndex = JSON.parse(fs.readFileSync(chaptersIndexPath, 'utf8'));
  let totalEntries = 0;
  let updatedEntries = 0;

  for (const chMeta of chaptersIndex) {
    const filePath = path.join(chaptersDir, chMeta.file);
    if (!fs.existsSync(filePath)) {
      console.warn(`Skipping missing file: ${chMeta.file}`);
      continue;
    }

    const entries = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    let fileModified = false;

    for (const entry of entries) {
      totalEntries++;
      let entryModified = false;

      if (entry.punishment === undefined) {
        entry.punishment = null;
        entryModified = true;
      }
      if (entry.classification === undefined) {
        entry.classification = null;
        entryModified = true;
      }
      if (entry.related === undefined) {
        entry.related = null;
        entryModified = true;
      }

      if (entryModified) {
        updatedEntries++;
        fileModified = true;
      }
    }

    if (fileModified) {
      fs.writeFileSync(filePath, JSON.stringify(entries, null, 2) + '\n', 'utf8');
      console.log(`Updated ${chMeta.file} (${entries.length} entries)`);
    } else {
      console.log(`Unchanged ${chMeta.file} (${entries.length} entries already have fields)`);
    }
  }

  console.log(`\nMigration complete: ${updatedEntries} / ${totalEntries} entries updated.`);
}

migrate();
