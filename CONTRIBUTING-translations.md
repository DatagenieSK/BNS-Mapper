# Contributing Translations & Glossary Reviews

The interface supports English, Hindi, Bengali, Tamil, Telugu, Marathi and Gujarati. Glossary entries currently support English, Hindi and Bengali.

> **Authoritative Text Policy:** We never machine-translate the statutory text of the Bharatiya Nyaya Sanhita, 2023. Only interface labels and glossary entries are localized; the official Gazette text remains authoritative.

---

## 1. Reviewing Glossary Terms (`data/glossary.json`)

Each entry in [`data/glossary.json`](./data/glossary.json) has:
```json
{
  "id": "term-mens-rea",
  "term_en": "Mens rea",
  "def_en": "...",
  "term_hi": "आपराधिक मनःस्थिति (दुराशय)",
  "def_hi": "TODO: Verify official Hindi Gazette definition",
  "term_bn": "অপরাধমূলক অভিপ্রায়",
  "def_bn": "TODO: Verify official Bengali translation definition",
  "related_sections": ["bns-14", "bns-100"],
  "reviewed": { "hi": false, "bn": false }
}
```

### How Native Speakers Can Review:
1. **Check Official Sources:** Prefer terms from the official Hindi/Bengali Gazette translations of BNS, 2023 or established Indian legal dictionaries. **Do not coin new legal terms.**
2. **Replace `TODO` Definitions:** Write a clear, accurate 1–2 sentence definition in `def_hi` or `def_bn`.
3. **Flip Review Flag:** Once verified, change `"reviewed": { "hi": true }` or `"bn": true`.
4. **No GitHub Setup Needed:** You can also click **"Suggest a correction"** on any glossary card to open a pre-filled GitHub Issue.

---

## 2. Interface Translations (`data/i18n/`)

- [`data/i18n/en.json`](./data/i18n/en.json)
- [`data/i18n/hi.json`](./data/i18n/hi.json)
- [`data/i18n/bn.json`](./data/i18n/bn.json)

- [Tamil](./data/i18n/ta.json)
- [Telugu](./data/i18n/te.json)
- [Marathi](./data/i18n/mr.json)
- [Gujarati](./data/i18n/gu.json)

Interface strings include Google Translate drafts. Native speakers should check terminology, plurals and short button labels. Entries starting with `@` match visible English phrases. Prefer named keys and `i18n.t` for new components. Mark legal content and user input with `translate="no"`. Run `node tests/study.mjs` after changes.

Keep all seven files in sync with identical keys. Any missing key will be flagged by the automated validator and will fall back to English in the browser.

---

## 3. Validating Changes Locally

Run:
```bash
node scripts/validate.js
```
The validator checks that:
- All seven locale files have matching keys.
- All `related_sections` in `data/glossary.json` exist in the BNS dataset.
- All `maps_to` IDs in `data/cases.json` exist, URLs use `https://`, and years are plausible.
