## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `guards` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a body with a `const` and two
terminating `if` guards — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `-5`, `0` and `7`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

### What Is Refused

Valid JavaScript, refused by design:

- **A bare object literal as an expression body,** `() => { a: 1 }`: JavaScript
  reads the `{` as a block, so the spelling is refused rather than read another
  way.
- **`return` with its operand on the next line.** JavaScript returns `undefined`
  there; FunctionalScript inserts no `;` at a newline as such.
- **A `;` after a guard's `}`:** the empty statement the language refuses
  ([module structure](../../modules/README.md)).
- **A word the block before a guard has read from an enclosing scope, bound again
  after the guard** (`capture shadowed`), whether read in a statement before the
  guard, in the condition or in the guard's block: in JavaScript every such read
  would have named the later `const` before its declaration.

Errors in both languages:

- **A body `const` written twice, or taking a parameter's name** (`duplicate id`).
  After a guard, a name the block has bound (a parameter, a `const` before the
  guard, or one after an earlier guard) is bound again in the same block.
- **`throw;` with no value,** and a line break between `throw` and its value,
  which JavaScript's restricted production forbids.

### Links

- A body `const` may shadow an outer name as in JavaScript; the [no-shadowing](../../todo/3150-shadowing.md) proposal covers the rest.
- A forward reference inside a body is tracked in [`body-const-forward-reference.md`](../../../fjs/compiler/parser/todo/body-const-forward-reference.md).
- A throw is for a panic on a broken invariant, not an expected error: [`fjs/AGENTS.md` §1.5](../../../fjs/AGENTS.md#15-never-use-trycatch-test-throwing-with-the-throw-key).
- Joins assigning several outer bindings are tracked in [reachable block ends](../../todo/3210-reachable-block-end.md).

### Approval

The language designer `sergey-shandar` explicitly approved source-shaped AST blocks and FAST completion in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019), under DESIGN.md §12. This preserves JavaScript fallthrough and unreachable source syntax while keeping control-flow decisions in FAST.

### Implementation

- An explicit bare `return;`, or `return` followed by the closing brace, means `return undefined`. Syntax AST retains the missing operand and the original source information; resolution supplies the value.
- Syntax AST does not analyze control flow. It retains statements after a return, throw, terminal conditional or loop, and source binding/capture checks still apply to them. FAST discards computations that cannot execute. FAST adds `return undefined` only when the function can complete normally.
- The syntax AST already retains the broader join forms even when FJS admission refuses them.
