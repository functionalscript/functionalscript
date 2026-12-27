## Development notes

**Status:** normative

### Links

The words `Number`, `String` and `Object` are reserved under
[global names](../../todo/2365-global-names.md).

### What Is Refused

Each of these is valid JavaScript, refused by design.

| Source | Message | Why |
|--------|---------|-----|
| `Number(a, b)`, `Number(...a)`, and the same shapes of `String` and `Boolean` | `Number takes one argument` (`String …`, `Boolean …`) | an operator takes a fixed set of operands |
| `[1].slice`, a member function read without its call | `prohibited property name` | a prototype is no value |
| `const x = Number;`, and so for each reserved global name | `reserved word` | the name is no value |
| `Number?.(x)`, `Object?.is` | `reserved word` | being no value, the word has no nullishness to guard |

### Approval

**Adopted:** the language designer, **sergey-shandar**, stated the operator principle in
[the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC),
the fixed set of operands included: "If we introduce a command as an
operator, like a language construction (e.g. `Number`, `+`, `*`) then we
require a specific set of arguments at compiler level. … So `Number` and
other complex objects, like `String` are operators, not functions."
