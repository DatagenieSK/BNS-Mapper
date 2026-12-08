/**
 * Relation Suggestion Seeder
 * Proposes candidate related sections from shared tags and chapter proximity,
 * marked with "reviewed": false and "suggested": true.
 * Writes candidates to data/suggested_relations.json so contributors can review
 * and promote confirmed links into data/relations.json via pull request.
 *
 * Usage: node tools/suggest_related.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');
const chaptersIndexPath = path.join(rootDir, 'data', 'chapters.json');
const chaptersDir = path.join(rootDir, 'data', 'chapters');
const relationsPath = path.join(rootDir, 'data', 'relations.json');
const outputPath = path.join(rootDir, 'data', 'suggested_relations.json');

function suggest() {
  const chaptersIndex = JSON.parse(fs.readFileSync(chaptersIndexPath, 'utf8'));
  const allSections = [];

  for (const chMeta of chaptersIndex) {
    const filePath = path.join(chaptersDir, chMeta.file);
    if (fs.existsSync(filePath)) {
      const entries = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      allSections.push(...entries);
    }
  }

  // Load confirmed relations to avoid duplicating already-reviewed pairs
  const confirmedPairs = new Set();
  if (fs.existsSync(relationsPath)) {
    const confirmed = JSON.parse(fs.readFileSync(relationsPath, 'utf8'));
    for (const rel of confirmed) {
      confirmedPairs.add(`${rel.source_id}::${rel.target_id}`);
      confirmedPairs.add(`${rel.target_id}::${rel.source_id}`);
    }
  }

  const genericTags = new Set(['new offence', 'property offence', 'landmark reform', 'major enhancement']);
  const suggestions = [];

  for (let i = 0; i < allSections.length; i++) {
    const a = allSections[i];
    const tagsA = new Set((a.tags || []).map(t => t.toLowerCase()).filter(t => !genericTags.has(t)));
    const candidates = [];

    for (let j = 0; j < allSections.length; j++) {
      if (i === j) continue;
      const b = allSections[j];

      if (confirmedPairs.has(`${a.id}::${b.id}`)) continue;

      const tagsB = (b.tags || []).map(t => t.toLowerCase()).filter(t => !genericTags.has(t));
      const sharedTags = tagsB.filter(t => tagsA.has(t));
      const sameChapter = a.chapter === b.chapter;

      if (sharedTags.length >= 2 || (sharedTags.length === 1 && sameChapter)) {
        const score = sharedTags.length * 2 + (sameChapter ? 1 : 0);
        candidates.push({
          source_id: a.id,
          target_id: b.id,
          relation: 'see_also',
          note: `Suggested via shared topic${sharedTags.length > 1 ? 's' : ''}: ${sharedTags.slice(0, 3).join(', ')}`,
          reviewed: false,
          suggested: true,
          score
        });
      }
    }

    candidates.sort((x, y) => y.score - x.score);
    for (const c of candidates.slice(0, 3)) {
      delete c.score;
      suggestions.push(c);
    }
  }

  fs.writeFileSync(outputPath, JSON.stringify(suggestions, null, 2) + '\n', 'utf8');
  console.log(`Generated ${suggestions.length} suggested relation candidates in data/suggested_relations.json.`);
}

suggest();
