## Development notes

**Status:** normative

### Implementation

- Failure equivalence deliberately allows reordering failing EDAG computations
  so that they fail earlier.
- Do not impose source-order barriers, identical evaluation counts or identical
  resource thresholds merely to preserve failure behavior.
- When we implement features of FunctionalScript, the first priority is a
  simplification of the VM, subject to these requirements
  ([compatibility](../compatibility/README.md)).

### Demo

The compiler demo offers the program `failure` in
[`module.f.js`](../module.f.js), with its real output.
