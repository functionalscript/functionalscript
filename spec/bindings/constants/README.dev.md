## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `constants` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js).

### Implementation

The syntax AST retains the written declaration group. Source resolution
expands it into individual declarations before FAST normalization.

### Links

`Array`, `Boolean`, `Number`, `Object` and `String` are reserved under
[global names](../../todo/2365-global-names.md). A DataJS document writes shared
values in its [normalized form](../../datajs/README.md#normalized-form).

### Approval

The language designer `sergey-shandar` approved the declaration-list desugaring in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12, and approved function groups in the
[implementation request](https://chatgpt.com/local/6b09bd1d-d70c-83e8-ac35-915adb53201e).
