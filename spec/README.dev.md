## Development notes

### Not supported yet

The design documents for the VM, I/O, serialization, and the rest of the
roadmap live in [`spec/todo/`](./todo/README.md), with the valid JavaScript
refused today while its decision is still owed in
[`spec/undecided/`](./undecided/README.md). Pages without example programs say
under *Examples* that theirs are still to come ([the plan](./todo/spec-tree.md)).

### DataJS

[`spec/datajs/`](./datajs/README.md) specifies **DataJS**, the interchange
format described above.

### Approval

Optional chaining's required
[language-design approval record](./todo/2335-optional-chaining.md#authorization-and-approval)
remains open.

### Roadmap

Unimplemented language features and remaining design work — ECMAScript
proposals and the like — are tracked in [`spec/todo/`](./todo/README.md). The
designs for I/O effects, the content-addressable VM, object identity,
mutability and serialization are in [`spec/design/`](./design/README.md).
Implemented behavior belongs in this document; a design record may remain
open for approval, proofs or follow-up work after its syntax has landed.

For the implementation, see [`fjs/compiler/README.md`](../fjs/compiler/README.md), the
compiler.
