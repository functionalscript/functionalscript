## Development notes

**Status:** implemented

### Implementation

The syntax AST retains the block and its opening token. Resolution enters a lexical region, gives each declaration a distinct binding identity, then flattens the resolved statements into their enclosing sequence. FAST uses its existing statements. FAST supplies `return undefined` if execution reaches the end of the owning function, and decides whether loops, which retain their transfer owners, can finish normally.

### Approval

The language designer `sergey-shandar` explicitly approved standalone AST blocks, flattening to FAST and distinct names for shadowed bindings in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019), as required by DESIGN.md §12. This preserves existing cross-scope shadowing; the separate [no-shadowing proposal](../../todo/3150-shadowing.md) remains open.
