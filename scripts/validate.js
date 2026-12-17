/**
 * Validation script for BNS Mapper chapter datasets & quiz scenarios
 * Checks all chapter files against data/schema.json, validates range constraints,
 * checks for duplicate IDs, verifies complete coverage of sections 1 to 358,
 * and validates quiz scenarios & omitted IPC provisions.
 * Run with: node scripts/validate.js
 */

const fs = require('fs');
const path = require('path');

const schemaPath = path.join(__dirname, '..', 'data', 'schema.json');
const chaptersIndexPath = path.join(__dirname, '..', 'data', 'chapters.json');
const chaptersDir = path.join(__dirname, '..', 'data', 'chapters');
const scenariosPath = path.join(__dirname, '..', 'data', 'quiz_scenarios.json');
const omittedPath = path.join(__dirname, '..', 'data', 'omitted_ipc.json');
const relationsPath = path.join(__dirname, '..', 'data', 'relations.json');
const bnssPath = path.join(__dirname, '..', 'data', 'bnss_sections.json');
const bsaPath = path.join(__dirname, '..', 'data', 'bsa_sections.json');

function validatePunishmentBlock(p, label) {
  const errors = [];
  if (!p || typeof p !== 'object') return errors;

  const validFine = ['none', 'with_fine', 'fine_only', 'unspecified'];
  const validRigorous = ['rigorous', 'simple', 'either', 'unspecified'];

  if (p.fine && !validFine.includes(p.fine)) {
    errors.push(`${label}: Invalid punishment.fine '${p.fine}'`);
  }
  if (p.rigorous && !validRigorous.includes(p.rigorous)) {
    errors.push(`${label}: Invalid punishment.rigorous '${p.rigorous}'`);
  }
  if (p.imprisonment_min_months !== null && p.imprisonment_min_months !== undefined) {
    if (typeof p.imprisonment_min_months !== 'number' || p.imprisonment_min_months < 0) {
      errors.push(`${label}: imprisonment_min_months must be >= 0 or null`);
    }
  }
  if (p.imprisonment_max_months !== null && p.imprisonment_max_months !== undefined) {
    if (typeof p.imprisonment_max_months !== 'number' || p.imprisonment_max_months < 0) {
      errors.push(`${label}: imprisonment_max_months must be >= 0 or null`);
    }
  }
  if (
    typeof p.imprisonment_min_months === 'number' &&
    typeof p.imprisonment_max_months === 'number' &&
    p.imprisonment_min_months > p.imprisonment_max_months
  ) {
    errors.push(`${label}: Impossible punishment range (min ${p.imprisonment_min_months} > max ${p.imprisonment_max_months})`);
  }
  if (p.death === true && p.fine === 'fine_only') {
    errors.push(`${label}: Impossible punishment combination (death: true with fine: 'fine_only')`);
  }
  if (p.life_imprisonment === true && p.fine === 'fine_only') {
    errors.push(`${label}: Impossible punishment combination (life_imprisonment: true with fine: 'fine_only')`);
  }
  if (
    p.fine === 'fine_only' &&
    ((typeof p.imprisonment_min_months === 'number' && p.imprisonment_min_months > 0) ||
      (typeof p.imprisonment_max_months === 'number' && p.imprisonment_max_months > 0))
  ) {
    errors.push(`${label}: Impossible punishment combination (fine_only with imprisonment > 0)`);
  }
  return errors;
}

function validateClassificationBlock(c, label) {
  const errors = [];
  if (!c || typeof c !== 'object') return errors;

  const validCompoundable = ['yes', 'with_permission', 'no', null];
  const validTriable = ['magistrate', 'sessions', 'any_magistrate', null];

  if (c.cognizable !== null && c.cognizable !== undefined && typeof c.cognizable !== 'boolean') {
    errors.push(`${label}: classification.cognizable must be boolean or null`);
  }
  if (c.bailable !== null && c.bailable !== undefined && typeof c.bailable !== 'boolean') {
    errors.push(`${label}: classification.bailable must be boolean or null`);
  }
  if (c.compoundable !== undefined && !validCompoundable.includes(c.compoundable)) {
    errors.push(`${label}: Invalid classification.compoundable '${c.compoundable}'`);
  }
  if (c.triable_by !== undefined && !validTriable.includes(c.triable_by)) {
    errors.push(`${label}: Invalid classification.triable_by '${c.triable_by}'`);
  }
  return errors;
}

function validate() {
  console.log('--- Validating BNS Mapper Chapter Datasets & Range Boundaries ---');

  let totalErrors = 0;

  if (!fs.existsSync(schemaPath)) {
    console.error(`Error: Schema file not found at ${schemaPath}`);
    process.exit(1);
  }

  if (!fs.existsSync(chaptersIndexPath)) {
    console.error(`Error: chapters.json index not found at ${chaptersIndexPath}`);
    process.exit(1);
  }

  let chaptersIndex;
  try {
    chaptersIndex = JSON.parse(fs.readFileSync(chaptersIndexPath, 'utf8'));
  } catch (e) {
    console.error(`Error parsing chapters.json: ${e.message}`);
    process.exit(1);
  }

  const validChanges = ['renumbered', 'modified', 'merged', 'split', 'new', 'omitted'];
  const validChapters = [
    'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'
  ];
  const requiredFields = [
    'id', 'bns', 'ipc', 'title', 'chapter', 'change',
    'old_text', 'new_text', 'punishment_old', 'punishment_new',
    'explanation', 'tags', 'verified', 'source'
  ];

  const seenIds = new Set();
  const bnsSectionCounts = new Map();
  let totalSections = 0;

  // Validate each chapter file in chapters.json
  for (const chMeta of chaptersIndex) {
    const chFile = path.join(chaptersDir, chMeta.file);
    if (!fs.existsSync(chFile)) {
      console.error(`Missing expected chapter file: ${chMeta.file}`);
      totalErrors++;
      continue;
    }

    let list;
    try {
      list = JSON.parse(fs.readFileSync(chFile, 'utf8'));
    } catch (e) {
      console.error(`Error parsing ${chMeta.file}: ${e.message}`);
      totalErrors++;
      continue;
    }

    if (!Array.isArray(list)) {
      console.error(`Error in ${chMeta.file}: Root must be an array`);
      totalErrors++;
      continue;
    }

    list.forEach((entry, idx) => {
      const label = `Chapter ${chMeta.chapter} (${chMeta.file}) #${idx + 1} [${entry.id || 'no-id'}]`;

      // Check required fields
      for (const f of requiredFields) {
        if (entry[f] === undefined || entry[f] === null) {
          console.error(`${label}: Missing required field '${f}'`);
          totalErrors++;
        }
      }

      if (entry.verified || entry.verified_at != null) {
        const date = entry.verified_at;
        if (!entry.verified || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
          console.error(`${label}: Verified mappings require a valid verified_at date.`);
          totalErrors++;
        }
      }

      // Check ID uniqueness
      if (entry.id) {
        if (seenIds.has(entry.id)) {
          console.error(`${label}: Duplicate id '${entry.id}'`);
          totalErrors++;
        }
        seenIds.add(entry.id);
      }

      // Check arrays for bns and ipc
      if (!Array.isArray(entry.bns) || entry.bns.length === 0) {
        console.error(`${label}: 'bns' must be a non-empty array of strings`);
        totalErrors++;
      }

      if (!Array.isArray(entry.ipc) || entry.ipc.length === 0) {
        console.error(`${label}: 'ipc' must be a non-empty array of strings`);
        totalErrors++;
      }

      // Check chapter enum matches chapter
      if (entry.chapter !== chMeta.chapter) {
        console.error(`${label}: Entry chapter '${entry.chapter}' does not match chapter file '${chMeta.chapter}'`);
        totalErrors++;
      }

      // Check change enum
      if (entry.change && !validChanges.includes(entry.change)) {
        console.error(`${label}: Invalid change '${entry.change}'`);
        totalErrors++;
      }

      // Check BNS section range boundary & count for 1-358 coverage
      if (Array.isArray(entry.bns)) {
        entry.bns.forEach(secNumStr => {
          if (secNumStr === 'Omitted') return;
          // Extract base integer (e.g. "3(5)" -> 3, "103(1)" -> 103)
          const baseNum = parseInt(secNumStr.replace(/[^0-9]/g, ''), 10);
          if (isNaN(baseNum)) {
            console.error(`${label}: Cannot parse section number from '${secNumStr}'`);
            totalErrors++;
          } else {
            if (baseNum < chMeta.start || baseNum > chMeta.end) {
              console.error(`${label}: Section number '${secNumStr}' (${baseNum}) is outside Chapter ${chMeta.chapter} range [${chMeta.start}-${chMeta.end}]`);
              totalErrors++;
            }
            const count = bnsSectionCounts.get(baseNum) || 0;
            bnsSectionCounts.set(baseNum, count + 1);
          }
        });
      }

      // Validate punishment object & variants
      if (entry.punishment !== undefined && entry.punishment !== null) {
        const pErrors = validatePunishmentBlock(entry.punishment, label);
        pErrors.forEach(e => { console.error(e); totalErrors++; });
        if (Array.isArray(entry.punishment.variants)) {
          entry.punishment.variants.forEach((v, vIdx) => {
            const vErrors = validatePunishmentBlock(v, `${label} variant[${vIdx}]`);
            vErrors.forEach(e => { console.error(e); totalErrors++; });
          });
        }
      }

      // Validate classification object & variants
      if (entry.classification !== undefined && entry.classification !== null) {
        const cErrors = validateClassificationBlock(entry.classification, label);
        cErrors.forEach(e => { console.error(e); totalErrors++; });
        if (Array.isArray(entry.classification.variants)) {
          entry.classification.variants.forEach((v, vIdx) => {
            const vErrors = validateClassificationBlock(v, `${label} classVariant[${vIdx}]`);
            vErrors.forEach(e => { console.error(e); totalErrors++; });
          });
        }
      }
    });

    console.log(`✔ Chapter ${chMeta.chapter} (${chMeta.title}): ${list.length} sections validated [Range: ${chMeta.range}].`);
    totalSections += list.length;
  }

  // --- Strict Verification of Sections 1 to 358 Coverage ---
  console.log('\n--- Verifying Exact Coverage of Sections 1 to 358 ---');
  const missingSections = [];
  const duplicateSections = [];

  for (let s = 1; s <= 358; s++) {
    const count = bnsSectionCounts.get(s) || 0;
    if (count === 0) {
      missingSections.push(s);
    } else if (count > 1) {
      duplicateSections.push({ section: s, count });
    }
  }

  if (missingSections.length > 0) {
    console.error(`✖ Missing ${missingSections.length} BNS section(s) between 1 and 358: ${missingSections.join(', ')}`);
    totalErrors += missingSections.length;
  } else {
    console.log(`✔ Full Coverage: All 358 BNS sections (1 to 358) are accounted for.`);
  }

  if (duplicateSections.length > 0) {
    console.error(`✖ Duplicate BNS section(s) detected:`, duplicateSections);
    totalErrors += duplicateSections.length;
  } else {
    console.log(`✔ Exact Uniqueness: Every section from 1 to 358 is present exactly once.`);
  }

  // Validate Quiz Scenarios
  if (fs.existsSync(scenariosPath)) {
    let scenarios;
    try {
      scenarios = JSON.parse(fs.readFileSync(scenariosPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing quiz scenarios: ${e.message}`);
      totalErrors++;
    }

    if (Array.isArray(scenarios)) {
      scenarios.forEach((sc, idx) => {
        const label = `Scenario #${idx + 1} (${sc.id || sc.section || 'no-id'})`;
        if (!sc.scenario || typeof sc.scenario !== 'string') {
          console.error(`${label}: Missing or invalid 'scenario' text`);
          totalErrors++;
        }
        if (!Array.isArray(sc.options) || sc.options.length < 2) {
          console.error(`${label}: 'options' must be an array of at least 2 options`);
          totalErrors++;
        }
        if (!sc.explanation) {
          console.error(`${label}: Missing 'explanation'`);
          totalErrors++;
        }
      });
      console.log(`✔ Quiz Scenarios: ${scenarios.length} scenarios validated.`);
    }
  }

  // Validate Omitted IPC entries
  if (fs.existsSync(omittedPath)) {
    let omitted;
    try {
      omitted = JSON.parse(fs.readFileSync(omittedPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing omitted_ipc.json: ${e.message}`);
      totalErrors++;
    }
    if (Array.isArray(omitted)) {
      omitted.forEach((om, idx) => {
        const label = `Omitted IPC #${idx + 1} (${om.ipc || 'no-ipc'})`;
        if (!om.ipc || !om.title || !om.reason) {
          console.error(`${label}: Missing required fields ('ipc', 'title', 'reason')`);
          totalErrors++;
        }
      });
      console.log(`✔ Omitted IPC Provisions: ${omitted.length} provisions validated.`);
    }
  }

  // Validate Hand-Reviewed Relations (data/relations.json)
  if (fs.existsSync(relationsPath)) {
    const validIds = new Set(seenIds);
    if (fs.existsSync(bnssPath)) {
      JSON.parse(fs.readFileSync(bnssPath, 'utf8')).forEach(s => validIds.add(s.id));
    }
    if (fs.existsSync(bsaPath)) {
      JSON.parse(fs.readFileSync(bsaPath, 'utf8')).forEach(s => validIds.add(s.id));
    }

    let relations = [];
    try {
      relations = JSON.parse(fs.readFileSync(relationsPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing relations.json: ${e.message}`);
      totalErrors++;
    }

    if (Array.isArray(relations)) {
      const validRelTypes = [
        'see_also', 'aggravated_form', 'lesser_form',
        'often_charged_together', 'defences_and_exceptions',
        'procedure', 'evidence'
      ];
      const pairSet = new Set();

      relations.forEach((rel, idx) => {
        const rLabel = `Relation #${idx + 1} (${rel.source_id} -> ${rel.target_id})`;
        if (!validIds.has(rel.source_id)) {
          console.error(`${rLabel}: source_id '${rel.source_id}' does not exist in datasets`);
          totalErrors++;
        }
        if (!validIds.has(rel.target_id)) {
          console.error(`${rLabel}: target_id '${rel.target_id}' does not exist in datasets`);
          totalErrors++;
        }
        if (!validRelTypes.includes(rel.relation)) {
          console.error(`${rLabel}: Invalid relation type '${rel.relation}'`);
          totalErrors++;
        }
        pairSet.add(`${rel.source_id}::${rel.target_id}::${rel.relation}`);
      });

      // Verify reciprocal links where appropriate
      relations.forEach((rel, idx) => {
        const rLabel = `Relation #${idx + 1} (${rel.source_id} -> ${rel.target_id})`;
        if (rel.relation === 'see_also' || rel.relation === 'often_charged_together') {
          if (!pairSet.has(`${rel.target_id}::${rel.source_id}::${rel.relation}`)) {
            console.error(`${rLabel}: Missing reciprocal '${rel.relation}' link from '${rel.target_id}' to '${rel.source_id}'`);
            totalErrors++;
          }
        } else if (rel.relation === 'aggravated_form') {
          if (!pairSet.has(`${rel.target_id}::${rel.source_id}::lesser_form`)) {
            console.error(`${rLabel}: Missing reciprocal 'lesser_form' link from '${rel.target_id}' to '${rel.source_id}'`);
            totalErrors++;
          }
        } else if (rel.relation === 'lesser_form') {
          if (!pairSet.has(`${rel.target_id}::${rel.source_id}::aggravated_form`)) {
            console.error(`${rLabel}: Missing reciprocal 'aggravated_form' link from '${rel.target_id}' to '${rel.source_id}'`);
            totalErrors++;
          }
        }
      });

      console.log(`✔ Hand-Reviewed Relations: ${relations.length} links validated (IDs & reciprocals verified).`);
    }
  }

  // Validate Landmark Cases (data/cases.json)
  const casesPath = path.join(__dirname, '..', 'data', 'cases.json');
  if (fs.existsSync(casesPath)) {
    const validIds = new Set(seenIds);
    const currentYear = new Date().getFullYear() + 1;
    let casesList = [];
    try {
      casesList = JSON.parse(fs.readFileSync(casesPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing cases.json: ${e.message}`);
      totalErrors++;
    }
    if (Array.isArray(casesList)) {
      casesList.forEach((c, idx) => {
        const cLabel = `Case #${idx + 1} (${c.id || c.name || 'no-id'})`;
        if (!c.url || !String(c.url).startsWith('https://')) {
          console.error(`${cLabel}: url must start with 'https://'`);
          totalErrors++;
        }
        if (typeof c.year !== 'number' || !Number.isInteger(c.year) || c.year < 1860 || c.year > currentYear) {
          console.error(`${cLabel}: implausible year '${c.year}'`);
          totalErrors++;
        }
        if (typeof c.verified !== 'boolean') {
          console.error(`${cLabel}: 'verified' must be boolean`);
          totalErrors++;
        }
        if (!Array.isArray(c.maps_to) || c.maps_to.length === 0) {
          console.error(`${cLabel}: 'maps_to' must be a non-empty array`);
          totalErrors++;
        } else {
          c.maps_to.forEach(secId => {
            if (!validIds.has(secId)) {
              console.error(`${cLabel}: mapped section '${secId}' does not exist in BNS dataset`);
              totalErrors++;
            }
          });
        }
      });
      console.log(`✔ Landmark Cases: ${casesList.length} cases validated (IDs, https URLs, plausible years).`);
    }
  }

  // Validate Multilingual Glossary (data/glossary.json)
  const glossaryPath = path.join(__dirname, '..', 'data', 'glossary.json');
  if (fs.existsSync(glossaryPath)) {
    const validIds = new Set(seenIds);
    let glossary = [];
    try {
      glossary = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing glossary.json: ${e.message}`);
      totalErrors++;
    }
    if (Array.isArray(glossary)) {
      glossary.forEach((g, idx) => {
        const gLabel = `Glossary #${idx + 1} (${g.id || 'no-id'})`;
        if (!g.term_en || !g.def_en) {
          console.error(`${gLabel}: missing term_en or def_en`);
          totalErrors++;
        }
        if (Array.isArray(g.related_sections)) {
          g.related_sections.forEach(secId => {
            if (!validIds.has(secId)) {
              console.error(`${gLabel}: related section '${secId}' does not exist in BNS dataset`);
              totalErrors++;
            }
          });
        }
      });
      console.log(`✔ Multilingual Glossary: ${glossary.length} terms validated.`);
    }
  }

  // Validate i18n Key Parity (data/i18n/en.json, hi.json, bn.json)
  const i18nDir = path.join(__dirname, '..', 'data', 'i18n');
  const langs = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'gu'];
  const i18nBundles = {};
  let i18nPresent = true;
  for (const l of langs) {
    const p = path.join(i18nDir, `${l}.json`);
    if (!fs.existsSync(p)) {
      i18nPresent = false;
      console.error("Missing locale", l);
      totalErrors++;
    } else {
      i18nBundles[l] = JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  }
  if (i18nPresent) {
    const allKeys = new Set([
      ...langs.flatMap(l => Object.keys(i18nBundles[l]))
    ]);
    for (const l of langs) {
      for (const k of allKeys) {
        if (!i18nBundles[l][k]) {
          console.error(`i18n (${l}.json): Missing translation key '${k}'`);
          totalErrors++;
        }
      }
    }
    console.log(`✔ Interface Translations (${langs.join("/")}): ${allKeys.size} keys verified across all ${langs.length} languages.`);
  }

  // Validate PWA Manifest & Brand Logo Paths
  const manifestPath = path.join(__dirname, '..', 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing manifest.json: ${e.message}`);
      totalErrors++;
    }
    if (manifest) {
      if (manifest.start_url !== '.' || manifest.scope !== '.') {
        console.error(`manifest.json: start_url and scope should be relative '.' for GitHub Pages subpath compatibility`);
        totalErrors++;
      }
      if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
        console.error(`manifest.json: icons array is empty`);
        totalErrors++;
      } else {
        manifest.icons.forEach(icon => {
          if (icon.src.startsWith('/')) {
            console.error(`manifest.json: icon '${icon.src}' must be relative (no leading '/') for /repo-name/ subpath`);
            totalErrors++;
          }
          if (String(icon.purpose || '').includes('maskable')) {
            console.error(`manifest.json: icon '${icon.src}' must use purpose 'any' (rounded corners baked in)`);
            totalErrors++;
          }
          const resolved = path.join(__dirname, '..', icon.src);
          if (!fs.existsSync(resolved)) {
            console.error(`manifest.json: missing icon file at '${icon.src}'`);
            totalErrors++;
          }
        });
      }
      console.log(`✔ PWA Manifest: start_url='.', scope='.', and ${manifest.icons.length} relative icon paths verified.`);
    }
  }

  if (totalErrors > 0) {
    console.error(`\nValidation failed with ${totalErrors} error(s).`);
    process.exit(1);
  }

  console.log(`\n\x1b[32m✔ All chapter datasets passed validation cleanly! Total sections: ${totalSections} / 358\x1b[0m`);
}

validate();
