## Development notes

### Not supported yet

Features the parser does not recognize yet, type annotations in comments among
them, are not supported yet. TypeScript-only syntax, mutation of a value's
contents, classes and general forward references remain outside the implemented
language. Loose equality (`== !=`) is not waiting for support:
it stays refused ([loose equality](./operators/dev/loose-equality/README.md)).
Each page's development notes list what it refuses, under *What Is Refused*
([page guide](./design/spec-pages.md)).

The valid JavaScript refused today while its decision is still owed is in
[`spec/undecided/`](./undecided/README.md). Pages without example programs say
under *Examples* that theirs are still to come ([the plan](./todo/spec-tree.md)).
The Roadmap section below says where the unimplemented features and the designs
are.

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
