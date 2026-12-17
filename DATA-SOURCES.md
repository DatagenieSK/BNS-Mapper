# Source and review register

## Enactment comparison on 17 December 2026

Each BNS record includes the opening PDF page in [Act 45 of 2023](https://egazette.gov.in/WriteReadData/2023/250883.pdf) and the corresponding [BPR&D table](https://bprd.mha.gov.in/uploads/pdf/COMPARISON%20SUMMARY%20BNS%20to%20IPC%20.pdf) pages. The comparison uses section numbers, combines subclauses, expands ranges and removes duplicate IPC numbers. Section 70 adds the related historical 376DA and section 189 adds IPC 143 for the membership penalty. These are editorial additions. Section 152 has no direct match. Repeal and savings in section 358 have no equivalent offence.

English extracts were assembled by PDF coordinates with normalised spacing and chapter headings removed. Section 106 is limited to subsection (1) because of [S.O. 850(E)](https://egazette.gov.in/WriteReadData/2024/252353.pdf#page=2). Penalty fields contain excerpts or study summaries. Ellipses separate selected passages. Read the whole section for conditions, exceptions, alternative sentences and repeat convictions. The explorer covers a subset and a maximum can apply only to an aggravated form.

This is an automated source comparison. PDF extraction can introduce errors. Independent legal review, later amendments, historical IPC text, procedural classifications and professional translation review remain open. The verification flag stays false pending that review. Interface checks cover seven locales. Statutory extracts remain in English.

## Scope

All entries are study aids. A citation identifies where to check a statement. It does not establish that the project independently verified the mapping, that reproducing a third party's version is authorised, or that the text is current.

| Dataset | Record and reference | Review limits |
|---|---|---|
| [BNS chapters](data/chapters) | Each ID has a source and verification flag. [Gazette text](https://egazette.gov.in/WriteReadData/2023/250883.pdf) | Summaries and comparisons. Verify commencement, amendments, sentences and exceptions separately. |
| [Procedure](data/bnss_sections.json), [evidence](data/bsa_sections.json), [omissions](data/omitted_ipc.json), [legacy sample](data/sections.json) | [BPR&D comparison of BNS and IPC](https://bprd.mha.gov.in/uploads/pdf/COMPARISON%20SUMMARY%20BNS%20to%20IPC%20.pdf) | Partial references. No inference of current legal equivalence. |
| [Cases](data/cases.json) | Case ID, citation, court, year, URL and review flag | Some links are search aids. Check the signed judgment and subsequent treatment before reliance. |
| [Glossary](data/glossary.json), [interface translations](data/i18n) | Per-term review flags and language files | Unofficial. Review English, Hindi and Bengali terms separately. Other locales supply interface labels. |
| [Practice questions](data/quiz_scenarios.json), [related sections](data/relations.json), [suggestions](data/suggested_relations.json) | Educational material with section references | Suggested relationships and generated questions are not judicial findings. |

Complete provenance and reuse rights for legacy entries have not been established. Do not import commercial commentaries, headnotes or publisher metadata without adequate rights. Check the applicable [Copyright Act](https://copyright.gov.in/documents/copyrightrules1957.pdf#page=42) and publication restrictions before redistribution.

## Selected commencement and amendment history

- **23 February 2024** — [S.O. 850(E)](https://egazette.gov.in/WriteReadData/2024/252353.pdf#page=2) appointed 1 July 2024 for BNS commencement with an exception for section 106(2).
- **1 July 2024** — For earlier conduct and proceedings, check [section 358](https://egazette.gov.in/WriteReadData/2023/250883.pdf#page=102) and all applicable transitional provisions.
- **17 December 2026** — Limited project review of those two sources. Later commencement of section 106(2) remains unconfirmed here. The calculator excludes that subsection. This is not a complete amendment audit. Consult the [Gazette](https://egazette.gov.in/) for later instruments.

## Maintaining records

The [per-section review register](https://datageniesk.github.io/BNS-Mapper/data/review-register.json) is generated from the actual records during deployment. Null dates indicate no documented verification. Only set verified after an independent source comparison. Record the date, section-specific official source URL and evidence of review in the change history. Reset verification if a material edit has not been reviewed.

Append newly confirmed commencement and amendment events with the instrument, publication and effective dates, scope, source and affected IDs. Update the language notices, tests, generated pages, quiz and punishment data as appropriate. Update the checked and next dates in js/review.js only after a fresh source review. Bump the notice version after material policy changes and update the service worker version. The weekly workflow checks dates and metadata. It does not discover new law.
