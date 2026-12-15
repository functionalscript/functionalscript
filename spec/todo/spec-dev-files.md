## Split the Specification pages into public and dev files

**Priority:** P3
**Status:** open

### Problem

A page of the [specification](../README.md) is read by two kinds of reader. The
production site shows it to someone who uses the language; the dev site and GitHub
show it to someone who maintains the language and the compiler. Most pages are
written for both at once: they carry a `**Status:**` label, links into the
repository (the demo's sources, issues in `todo/`, the implementation, the register
of refused constructs, `fjs.dev`, GitHub), stubs that say a page has no examples
yet, and sometimes a record of who approved a feature. At `73ddfa84`, 83 of the 88
sources the production site publishes carried at least one of them.

Hiding it by heading name, by marker or by removing links works on some of it and
fails silently on the rest: a prose sentence about an approval, a link inside a
paragraph and a "follow-up" are what a filter cannot see.

### Proposal

Split each page into two files, as [writing a page](../design/spec-pages.md)
describes: `README.md` for the public site, and `README.dev.md` beside it for
everything else. The dev site shows both on one page; the production site reads only
the first. `spec/modules/export-let/` is the first page split this way.

The public file is rewritten to stand alone, not cut: where a sentence said
"follow-up" or linked an issue, it says what the compiler does today, and the
original goes to the dev file.

### Tasks

- [ ] Convert the documents that are not READMEs into directories, so each can have a
      dev file and appear in the menu: `spec/command-line/` (`checking`, `file-types`,
      `json-input`, `output`, `source-text`). `output.md` is the page the site names as the
      output formats, so it goes last. `spec/modules/imports.md` became a directory in the
      pull request that split `modules/`.
- [ ] Split the pages below, one chapter at a time, and review each public file as it is
      written.
- [x] Move `spec/named-imports.md`, a completed proposal with its authorization record, to
      `spec/design/`, and take the link to it out of the imports page. Done in the pull
      request that split the overview; when the imports page gets its dev file, point it at
      [`spec/design/named-imports.md`](../design/named-imports.md) there.
- [ ] When every page is split, make the production site refuse a public page that links into
      the repository, so a link cannot come back unnoticed.
- [ ] Say in [`spec-tree.md`](./spec-tree.md) that the page shape it describes is the
      public file's, with the rest in the dev file.

What each page needs, from the scan at `73ddfa84` (a page the work has since changed may
no longer need all of it):

**Overview**

- [x] [`spec/README.md`](../README.md) — split: the roadmap, the plan, the approval record and the DataJS and design links are in its dev file
- [x] [`spec/design/named-imports.md`](../design/named-imports.md) — moved, not split: a completed proposal and its authorization record

**bindings**

- [x] [`spec/bindings/constants/README.md`](../bindings/constants/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/destructuring/README.md`](../bindings/destructuring/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/globals/README.md`](../bindings/globals/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/intrinsic-names/README.md`](../bindings/intrinsic-names/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/literal-words/README.md`](../bindings/literal-words/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/var/README.md`](../bindings/var/README.md) — split: the dev notes are in its dev file
- [x] [`spec/bindings/variables/README.md`](../bindings/variables/README.md) — split: the dev notes are in its dev file

**built-ins**

- [x] [`spec/built-ins/eval/README.md`](../built-ins/eval/README.md) — split with the rest of the built-ins chapter
- [x] [`spec/built-ins/member-functions/README.md`](../built-ins/member-functions/README.md) — split with the rest of the built-ins chapter
- [x] [`spec/built-ins/reference-map/README.md`](../built-ins/reference-map/README.md) — split with the rest of the built-ins chapter
- [x] [`spec/built-ins/static-functions/README.md`](../built-ins/static-functions/README.md) — split with the rest of the built-ins chapter
- [x] [`spec/built-ins/static-functions/guarded/README.md`](../built-ins/static-functions/guarded/README.md) — split with the rest of the built-ins chapter

**command-line**

- [x] [`spec/command-line/README.md`](../command-line/README.md) — split with the rest of the command-line chapter
- [x] [`spec/command-line/checking/README.md`](../command-line/checking/README.md) — split with the rest of the command-line chapter; the document became a directory
- [x] [`spec/command-line/file-types/README.md`](../command-line/file-types/README.md) — split with the rest of the command-line chapter; the document became a directory
- [x] [`spec/command-line/json-input/README.md`](../command-line/json-input/README.md) — split with the rest of the command-line chapter; the document became a directory
- [x] [`spec/command-line/output/README.md`](../command-line/output/README.md) — split with the rest of the command-line chapter; the document became a directory
- [x] [`spec/command-line/source-text/README.md`](../command-line/source-text/README.md) — split with the rest of the command-line chapter; the document became a directory

**control-flow**

- [x] [`spec/control-flow/blocks/README.md`](../control-flow/blocks/README.md) — split with the rest of the control-flow chapter
- [x] [`spec/control-flow/guards/README.md`](../control-flow/guards/README.md) — split with the rest of the control-flow chapter
- [x] [`spec/control-flow/loops/README.md`](../control-flow/loops/README.md) — split with the rest of the control-flow chapter
- [x] [`spec/control-flow/switch/README.md`](../control-flow/switch/README.md) — split with the rest of the control-flow chapter
- [x] [`spec/control-flow/switch/default-position/README.md`](../control-flow/switch/default-position/README.md) — split with the rest of the control-flow chapter

**conversions**

- [x] [`spec/conversions/bigint/README.md`](../conversions/bigint/README.md) — split with the rest of the conversions chapter
- [x] [`spec/conversions/boolean/README.md`](../conversions/boolean/README.md) — split with the rest of the conversions chapter
- [x] [`spec/conversions/guarded/README.md`](../conversions/guarded/README.md) — split with the rest of the conversions chapter
- [x] [`spec/conversions/number/README.md`](../conversions/number/README.md) — split with the rest of the conversions chapter
- [x] [`spec/conversions/operands/README.md`](../conversions/operands/README.md) — split with the rest of the conversions chapter
- [x] [`spec/conversions/string/README.md`](../conversions/string/README.md) — split with the rest of the conversions chapter

**functions**

- [x] [`spec/functions/README.md`](../functions/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/body-end/README.md`](../functions/body-end/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/call-statements/README.md`](../functions/call-statements/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/call-statements/expression-statements/README.md`](../functions/call-statements/expression-statements/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/calls/README.md`](../functions/calls/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/captures/README.md`](../functions/captures/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/function-outputs/README.md`](../functions/function-outputs/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/names-and-identity/README.md`](../functions/names-and-identity/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/parameters/README.md`](../functions/parameters/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/parameters/limit/README.md`](../functions/parameters/limit/README.md) — split with the rest of the functions chapter
- [x] [`spec/functions/unreachable/README.md`](../functions/unreachable/README.md) — split with the rest of the functions chapter

**lexical**

- [x] [`spec/lexical/comments/README.md`](../lexical/comments/README.md) — split: the dev notes are in its dev file
- [x] [`spec/lexical/identifiers/README.md`](../lexical/identifiers/README.md) — split: the dev notes are in its dev file
- [x] [`spec/lexical/string-escapes/README.md`](../lexical/string-escapes/README.md) — split: the dev notes are in its dev file
- [x] [`spec/lexical/whitespace/README.md`](../lexical/whitespace/README.md) — split: the dev notes are in its dev file

**modules**

- [x] [`spec/modules/README.md`](../modules/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/empty-pattern-export/README.md`](../modules/empty-pattern-export/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/empty-statements/README.md`](../modules/empty-statements/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/export-after-default/README.md`](../modules/export-after-default/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/export-let/README.md`](../modules/export-let/README.md) — split in the pull request that filed this issue
- [x] [`spec/modules/exports/README.md`](../modules/exports/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/exports/then/README.md`](../modules/exports/then/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/import-after-export/README.md`](../modules/import-after-export/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/imports/README.md`](../modules/imports/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/no-export/README.md`](../modules/no-export/README.md) — split with the rest of the modules chapter
- [x] [`spec/modules/throw-position/README.md`](../modules/throw-position/README.md) — split with the rest of the modules chapter

**operators**

- [x] [`spec/operators/README.md`](../operators/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/comma/README.md`](../operators/comma/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/grouping/README.md`](../operators/grouping/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/in/README.md`](../operators/in/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/in/computed-key/README.md`](../operators/in/computed-key/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/instanceof/README.md`](../operators/instanceof/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/instanceof/other-classes/README.md`](../operators/instanceof/other-classes/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/loose-equality/README.md`](../operators/loose-equality/README.md) — split with the rest of the operators chapter
- [x] [`spec/operators/this/README.md`](../operators/this/README.md) — split with the rest of the operators chapter

**principles**

- [x] [`spec/principles/README.md`](../principles/README.md) — split: the dev notes are in its dev file

**property-access**

- [x] [`spec/property-access/README.md`](../property-access/README.md) — split with the rest of the property-access chapter
- [x] [`spec/property-access/entries/README.md`](../property-access/entries/README.md) — split with the rest of the property-access chapter
- [x] [`spec/property-access/optional-chaining/README.md`](../property-access/optional-chaining/README.md) — split with the rest of the property-access chapter
- [x] [`spec/property-access/prototype-calls/README.md`](../property-access/prototype-calls/README.md) — split with the rest of the property-access chapter
- [x] [`spec/property-access/prototype-names/README.md`](../property-access/prototype-names/README.md) — split with the rest of the property-access chapter
- [x] [`spec/property-access/runtime-keys/README.md`](../property-access/runtime-keys/README.md) — split with the rest of the property-access chapter

**values**

- [x] [`spec/values/README.md`](../values/README.md) — split with the rest of the values chapter
- [x] [`spec/values/arrays/README.md`](../values/arrays/README.md) — split with the rest of the values chapter
- [x] [`spec/values/arrays/holes/README.md`](../values/arrays/holes/README.md) — split with the rest of the values chapter
- [x] [`spec/values/bigints/README.md`](../values/bigints/README.md) — split with the rest of the values chapter
- [x] [`spec/values/numbers/README.md`](../values/numbers/README.md) — split with the rest of the values chapter
- [x] [`spec/values/objects/README.md`](../values/objects/README.md) — split with the rest of the values chapter
- [x] [`spec/values/objects/proto-key/README.md`](../values/objects/proto-key/README.md) — split with the rest of the values chapter
- [x] [`spec/values/strings/README.md`](../values/strings/README.md) — split with the rest of the values chapter
- [x] [`spec/values/strings/apostrophe-escape/README.md`](../values/strings/apostrophe-escape/README.md) — split with the rest of the values chapter
- [x] [`spec/values/template-literals/README.md`](../values/template-literals/README.md) — split with the rest of the values chapter

### Related

- [Writing a page](../design/spec-pages.md): what goes in each file.
- [Specification tree](./spec-tree.md): the shape of a page.
- [The Specification section of the production site](../../fjs/website/todo/production-site-specification-page.md).
- [Links to the CLI documentation](../../fjs/website/todo/production-cli-documentation-links.md),
  the same question for the CLI reference.
