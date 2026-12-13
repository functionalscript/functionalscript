# Language Specification: Design

Design decisions and sketches for the language and its implementations. They
are not open work and carry no issue header; the open work is in
[`spec/todo/`](../todo/README.md). The numbered ones moved from the main spec
README and keep their old section numbers:

|Document|Topic|
|--------|-----|
|[io-effects](./io-effects.md)|§5 — I/O with effects: `Effect`, operations, runners|
|[content-addressable-vm](./content-addressable-vm.md)|§6 — content-addressable VM, hashing|
|[object-identity](./object-identity.md)|§7 — object identity, custom dictionaries, `Map`|
|[mutability](./mutability.md)|§8 — mutable objects and ownership tracking|
|[serialization](./serialization.md)|§9 — EDAG as data, CBOR, bytecode as VM-internal|
|[vm-command-format](./vm-command-format.md)|NPN command format of the VM|
|[design-principles](./design-principles.md)|design principles of the "ideal" FJS `0.*`|
|[function groups](./function-groups.md)|Mutual recursion, shared capture frames and function identity|
|[function-frame](./3111-function-frame.md)|NaNVM function objects: frames and captured values, VM-internal|
|[call-like-instructions](./9100-call-like-instructions.md)|VM-internal bytecode for calls|

## What the public site shows

The production site renders `spec/` as its Specification section, so a page there
states what the language does. The dev site and GitHub render the sources whole. A
page may therefore carry what the public site leaves out, and the site skips it:

- the directories `todo/`, `design/`, `undecided/` and `datajs/`, with this page;
- a paragraph that opens with a bold `**Status:**`;
- a section whose heading is exactly `Approval`, `Design approval`,
  `Implementation evidence` or `Roadmap`, with its subsections, up to the next heading of its
  own level or above;
- the link of a link into the repository, whether it opens on the dev site (`fjs.dev`) or
  on GitHub: the page shows the link's text, and the source keeps the link.

Put the record of who approved a feature, and where, in an `## Approval` section
before the page's `## Reference`, not in its prose. A heading with another name,
such as `Approvals`, is published. The names are `internalHeadings` in
[`specification/module.f.js`](../../fjs/website/production-site/specification/module.f.js),
which also holds the filter.
