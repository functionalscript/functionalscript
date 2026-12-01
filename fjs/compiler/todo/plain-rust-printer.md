## Emit plain Rust directly for compiler files

**Priority:** P3
**Status:** wip

The CLI currently asks for syntax highlighting and immediately flattens it into
a string. Rendering the 112,110-byte Rust output for `fjs/types/list/module.f.js`
at [commit `2f149cba`](https://github.com/functionalscript/functionalscript/commit/2f149cba9129b7b88b638e04e22aee0a70d12868) took 4.51 CPU seconds to assign identifier
kinds and flatten the runs. Joining the already rendered tokens took 1.82 milliseconds.

- Select plain or highlighted token rendering when constructing the shared Rust
  printer. The file writer needs plain text, and the browser compiler needs runs.
- Preserve the emitted bytes and diagnostics for generic and native Rust, in
  both the interpreted-value and linked-graph compiler routes.
- Verify parity and measure the file route with the new printer.
