## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `staticFunctions` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — the static functions as values:
`Object.is`, the `Number` predicates, `Object.entries`, `Math.fround`,
`encodeURIComponent` and `Number.MAX_VALUE` — with every
output `fjs compile` makes of it: the expression graph (EDAG), the Rust and
the WebAssembly that Rust builds to. Its Run button calls the default export
with `0`, `1.5` and `0.1`, as JavaScript and as WebAssembly, and shows what each
call returned or threw.

### Links

- The [`encodeURIComponent` proposal and approval](../../todo/2360-built-in.md#encodeuricomponent-proposal-and-approval) record the admission.
- Undefined-valued properties: [undefined-valued properties](../../todo/1010-undefined-property.md).
- The `Math` admissions:
  - [mathmin-proposal-and-approval](../../todo/2360-built-in.md#mathmin-proposal-and-approval)
  - [mathmax-proposal-and-approval](../../todo/2360-built-in.md#mathmax-proposal-and-approval)
  - [mathsqrt-mathceil-and-mathimul-proposal-and-approval](../../todo/2360-built-in.md#mathsqrt-mathceil-and-mathimul-proposal-and-approval)
  - [mathabs-proposal-and-approval](../../todo/2360-built-in.md#mathabs-proposal-and-approval)
  - [mathfloor-proposal-and-approval](../../todo/2360-built-in.md#mathfloor-proposal-and-approval)
  - [mathtrunc-proposal-and-approval](../../todo/2360-built-in.md#mathtrunc-proposal-and-approval)
  - [mathfround-proposal-and-approval](../../todo/2360-built-in.md#mathfround-proposal-and-approval)
  - [mathclz32-and-mathround-proposal-and-approval](../../todo/2360-built-in.md#mathclz32-and-mathround-proposal-and-approval)
- The `Object` and `Number` namespaces follow the [global-name rule](../../todo/2365-global-names.md); each later member is an admission of its own ([built-ins](../../todo/2360-built-in.md)).
- The runtime's proof checks every admitted static detached and on its namespace: [`fjs/js/static`](../../../fjs/js/static/module.f.js).
- A read reaches the graph as the node of its name, described in [`fjs/edag`](../../../fjs/edag/README.md); each body is written once in the `statics` table of [`fjs/js/runtime`](../../../fjs/js/runtime/README.md).

### Approval

**Language-design approval:** **sergey-shandar** explicitly requested this constant lowering in [the working session](https://chatgpt.com/local/01a19f98-0942-73e9-86cb-c7b41536801e). The separate [MAX_VALUE approval](../../todo/2360-built-in.md#numbermax_value-proposal-and-approval) extends that lowering to the largest finite value, and the [MIN_SAFE_INTEGER and MIN_VALUE approval](../../todo/2360-built-in.md#numbermin_safe_integer-and-numbermin_value-proposal-and-approval) to the two lower limits.

**sergey-shandar** decided the refusal of `Object?.is` in [the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC): "`Object?.is` doesn't make any sense."
