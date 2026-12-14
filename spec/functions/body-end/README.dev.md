## Development notes

**Status:** implemented

### Implementation

FAST normalization adds the `undefined` return only to a normally completing path. Terminal branches and unconditional loops need no fallback return.

### Approval

The completion contract's language-design approval is recorded in [bodies and guards](../../control-flow/guards/README.md).
