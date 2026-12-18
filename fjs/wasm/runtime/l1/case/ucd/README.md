# Unicode Character Database 17.0.0: the source of L1's case tables

The three `.txt` files here are files of the Unicode Character Database (UCD),
version **17.0.0**, unchanged. [The generator](./module.f.js) reads them and
writes [L1's case tables](../gen.module.f.js), which `toUpperCase` and
`toLowerCase` of [L1](../../module.f.js) apply. `npm run gen` runs it with the
other generators, so CI fails on a table that differs from what these files
give. The generator reads only these files, never the network.

## Origin

| File | Header date | Bytes | SHA-256 |
|---|---|---|---|
| `UnicodeData.txt` | (no header) | 2,198,209 | `2e1efc1dcb59c575eedf5ccae60f95229f706ee6d031835247d843c11d96470c` |
| `SpecialCasing.txt` | 2025-07-31, 22:11:55 GMT | 17,049 | `efc25faf19de21b92c1194c111c932e03d2a5eaf18194e33f1156e96de4c9588` |
| `DerivedCoreProperties.txt` | 2025-07-30, 23:55:08 GMT | 1,134,783 | `24c7fed1195c482faaefd5c1e7eb821c5ee1fb6de07ecdbaa64b56a99da22c08` |

- The release: [Unicode 17.0.0](https://www.unicode.org/versions/Unicode17.0.0/).
- Where Unicode publishes the files:
  - <https://www.unicode.org/Public/17.0.0/ucd/UnicodeData.txt>
  - <https://www.unicode.org/Public/17.0.0/ucd/SpecialCasing.txt>
  - <https://www.unicode.org/Public/17.0.0/ucd/DerivedCoreProperties.txt>

  These copies are byte for byte the files there (checked on 2026-12-18 by
  the SHA-256 above). They were first downloaded from the Unicode
  Consortium's own repository of its tools and data, `unicode-org/unicodetools`:

  - <https://github.com/unicode-org/unicodetools/blob/main/unicodetools/data/ucd/17.0.0/UnicodeData.txt>
  - <https://github.com/unicode-org/unicodetools/blob/main/unicodetools/data/ucd/17.0.0/SpecialCasing.txt>
  - <https://github.com/unicode-org/unicodetools/blob/main/unicodetools/data/ucd/17.0.0/DerivedCoreProperties.txt>

- What the files mean: [UAX #44, Unicode Character Database](https://www.unicode.org/reports/tr44/);
  the case maps: [The Unicode Standard 17.0, chapter 3, section 3.13, Default Case Algorithms](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-3/).

## License

The files are © Unicode, Inc., under the Unicode License v3
(SPDX `Unicode-3.0`), whose text is [LICENSE.txt](./LICENSE.txt), a copy of
<https://www.unicode.org/license.txt> as of 2026-12-18. It allows copying and
redistributing the data files with that notice kept.

## What the tables take

- `UnicodeData.txt`: the simple maps, fields 12 (upper) and 13 (lower).
- `SpecialCasing.txt`: the unconditional maps (to more than one code point,
  such as `ß` to `SS`), which replace the simple ones. Its conditional maps
  are left out: those of a language apply to no JavaScript case conversion,
  and the final sigma is L1's own rule.
- `DerivedCoreProperties.txt`: the ranges of `Cased` and `Case_Ignorable`,
  which the final sigma rule reads.

The tables these files give equal those of Node 26 (ICU 78, Unicode 17.0):
`toUpperCase` and `toLowerCase` of every code point, and `\p{Cased}` and
`\p{Case_Ignorable}`, were compared once outside the repository. An engine
with another Unicode version may answer otherwise; the proofs of L1 check
goldens, not the engine at hand.

## A new Unicode version

Replace the three files by those of the new version, update this page (the
version, links, dates, sizes and hashes), run `npm run gen`, and check the
goldens in [the L1 proofs](../../proof.f.js).
