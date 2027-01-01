## Development notes

**Status:** normative, with one open question below

### Who Decided

- The language designer approved the exception on November 24, 2026
  ([value identity](../../todo/value-identity.md), its first task).
- On December 30, 2026, he confirmed that identity in FunctionalScript differs
  from JavaScript's from the first release, in the content-addressable style. He
  said so in a conversation, so his exact wording is not recorded here.

### Open: How Much More Is Promised

The page promises only what holds under each reading of that decision:

| Reading | What it adds to the page |
|---------|--------------------------|
| as approved in November | nothing, and it says that even `a === a` may be `false` |
| a value is always itself | `a === a` is `true` for every value |
| content decides | equal contents always compare `true`, so *Not a Stable Choice* goes away |

A program written to the page is right under all three. Whether an array or an
object always equals itself is left out on purpose. For a function
[names and identity](../../functions/names-and-identity/README.md) promises it.

### Implementation

- `fjs compile` shares a value because it evaluates the closed parts of a
  function ahead of time
  ([precomputation](../../../fjs/edag/todo/precompute-closed-nodes.md)).
- The compiler's own code that decides something by identity is listed in
  [identity dependence](../../../todo/identity-dependence.md).
- What each executor shares is in
  [execution models](../../../fjs/edag/execution-models.md).

The compiler demo has no programs for this page yet.
