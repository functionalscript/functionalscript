## Emit plain Rust directly for compiler files

**Priority:** P3
**Status:** wip

The CLI currently asks for syntax highlighting and immediately flattens it into
a string. On 112,110 bytes of generated Rust, assigning identifier kinds and
flattening the resulting runs took 4.51 CPU seconds. Joining the already
rendered tokens took 1.82 milliseconds.

- Select plain or highlighted token rendering when constructing the shared Rust
  printer. The file writer needs plain text, and the browser compiler needs runs.
- Preserve the emitted bytes and diagnostics for generic and native Rust, in
  both the interpreted-value and linked-graph compiler routes.
- Verify parity and measure the file route with the new printer.
