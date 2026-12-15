## Development notes

**Status:** implemented

### Implementation

Syntax AST preserves statements after a return, throw or terminal control-flow statement. FAST normalization discards computations that cannot execute.

### Approval

The completion contract's language-design approval is recorded in [bodies and guards](../../control-flow/guards/README.md).
