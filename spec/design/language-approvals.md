# Language-Design Approval Records

Where a language feature came from, as the specification pages once recorded
it: who approved it and where. The public specification pages state what the
language does; the records stay here, for contributors, under
[DESIGN.md §12](../../doc/DESIGN.md#new-language-features-start-with-a-todo).
Each record keeps the words and links its page carried.

## Constants

From [`spec/bindings/constants`](../bindings/constants/README.md).

Declaration groups: the language designer `sergey-shandar` approved this
desugaring in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12.

Function groups: the language designer approved function groups in the
[implementation request](https://chatgpt.com/local/6b09bd1d-d70c-83e8-ac35-915adb53201e).

## Destructuring

From [`spec/bindings/destructuring`](../bindings/destructuring/README.md).

`sergey-shandar` approved the original binding-pattern syntax and lowering
in [#2861](https://github.com/functionalscript/functionalscript/pull/2861#issuecomment-6152917345).
He explicitly approved array rest in the
[working session](https://chatgpt.com/c/6af4b740-b0c0-8191-8471-4aa5a50fa03a):
"implement rest destructing by lowering and use `slice`". This increment
covers existing binding-pattern positions.

He explicitly approved object rest after the entry-enumeration, filtering,
and reconstruction proposal in this
[working session](https://chatgpt.com/local/6af76317-5c08-8191-b451-685c94478033):
"update 3840 and then implement the rest object spread."
This covers object-rest bindings in the existing pattern positions. Computed
binding keys beyond literals and patterns under rest parameters remain the
separate follow-ups above.

## Variables

From [`spec/bindings/variables`](../bindings/variables/README.md).

`sergey-shandar` approved named `let` declarations without initializers and
their JavaScript-compatible `undefined` initialization in the
[design session](https://chatgpt.com/local/01a1908b-f970-713f-b7cb-e16f7ffb2006).
This supersedes the earlier initializer-required restriction and closes the
former `3225-definite-assignment.md` proposal. Familiar JavaScript source can
be parsed and lowered through the existing binding model without path
analysis; the tradeoff is allowing the starting value to be implicit.

`sergey-shandar` approved the bounded ordinary conditional joins and partly
returning branches in the
[design session](https://chatgpt.com/local/01a1908b-f970-713f-b7cb-e16f7ffb2006).
The [reachable-block-end issue](../todo/3210-reachable-block-end.md)
records the separately approved increments and remaining admission limits.

`sergey-shandar` approved assignments in expression blocks and serialization to
that spelling in the
[design session](https://chatgpt.com/local/01a185f1-43c3-7453-babf-5d7d9cc48000).

`sergey-shandar` approved the general binding, capture and loop rules in
[PR #3167](https://github.com/functionalscript/functionalscript/pull/3167#issuecomment-6350745131).
The earlier single-variable `let`/`while` subset was approved in
[PR #2852](https://github.com/functionalscript/functionalscript/pull/2852#issuecomment-6136592213).
The [capture compatibility record](../bindings/variables/README.md#capture-compatibility)
describes the extension's replacement of the earlier post-loop capture policy.

## Static functions

From [`spec/built-ins/static-functions`](../built-ins/static-functions/README.md).

**Language-design approval:** **sergey-shandar** explicitly requested the
`Number` constant lowering in [the working session](https://chatgpt.com/local/01a19f98-0942-73e9-86cb-c7b41536801e).
The separate [MAX_VALUE approval](../todo/2360-built-in.md#numbermax_value-proposal-and-approval)
extends that lowering to the largest finite value, and the
[MIN_SAFE_INTEGER and MIN_VALUE approval](../todo/2360-built-in.md#numbermin_safe_integer-and-numbermin_value-proposal-and-approval)
to the two lower limits.

The [proposal and approval](../todo/2360-built-in.md#encodeuricomponent-proposal-and-approval)
record the admission of `encodeURIComponent`.

Each `Math` function's admission is recorded in
[`spec/todo/2360-built-in.md`](../todo/2360-built-in.md):
[`Math.min`](../todo/2360-built-in.md#mathmin-proposal-and-approval),
[`Math.max`](../todo/2360-built-in.md#mathmax-proposal-and-approval),
[`Math.sqrt`, `Math.ceil` and `Math.imul`](../todo/2360-built-in.md#mathsqrt-mathceil-and-mathimul-proposal-and-approval),
[`Math.abs`](../todo/2360-built-in.md#mathabs-proposal-and-approval),
[`Math.floor`](../todo/2360-built-in.md#mathfloor-proposal-and-approval),
[`Math.trunc`](../todo/2360-built-in.md#mathtrunc-proposal-and-approval),
[`Math.fround`](../todo/2360-built-in.md#mathfround-proposal-and-approval),
[`Math.clz32` and `Math.round`](../todo/2360-built-in.md#mathclz32-and-mathround-proposal-and-approval).

**sergey-shandar** decided the refusal of `Object?.is` in
[the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC): "`Object?.is` doesn't make any
sense."

## Blocks

From [`spec/control-flow/blocks`](../control-flow/blocks/README.md).

The language designer `sergey-shandar` explicitly approved standalone AST blocks,
flattening to FAST and distinct names for shadowed bindings in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
as required by DESIGN.md §12.

## Guards

From [`spec/control-flow/guards`](../control-flow/guards/README.md).

The language designer `sergey-shandar` explicitly approved source-shaped
AST blocks and FAST completion in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12.

## Loops

From [`spec/control-flow/loops`](../control-flow/loops/README.md).

Post-test `do…while`: the language designer approved this lowering in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

The general loop and binding extension was approved by `sergey-shandar` in
[PR #3167](https://github.com/functionalscript/functionalscript/pull/3167#issuecomment-6350745131).
The [variables approval record](#variables)
also preserves the approval of the earlier single-variable loop subset.

Classic `for` desugaring was explicitly requested by `sergey-shandar` in the
[implementation session](https://chatgpt.com/local/01a1890d-59f3-7124-b8e8-a763dc98c003).
The [authorization and scope record](../todo/3270-for.md#classic-for-authorization-and-scope)
quotes that request and lists the implemented header variants. No separate
formal approval comment is recorded beyond that request. The general-loop
approval above covers `while` and bindings, not classic `for`.

`sergey-shandar` explicitly requested the spread-based `for…of` implementation
in the [working session](https://chatgpt.com/local/01a19e8c-c68a-733e-86e5-9dde72899035).
The [authorization record](../todo/3270-for.md#forof-implementation-authorization)
quotes the request. This admits the braced `const`/`let` declaration forms
above; the earlier syntax-only request did not admit iteration semantics.

## Call statements

From [`spec/functions/call-statements`](../functions/call-statements/README.md).

**sergey-shandar** approved the design in
[#3095](https://github.com/functionalscript/functionalscript/pull/3095#issuecomment-6296293233),
as [DESIGN.md §12](../../doc/DESIGN.md#new-language-features-start-with-a-todo)
requires.

Array-led call statements: the language designer `sergey-shandar` approved this
increment in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

## String escapes

From [`spec/lexical/string-escapes`](../lexical/string-escapes/README.md).

Braced Unicode escapes: the language designer `sergey-shandar` approved this
increment in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12.

## Comma

From [`spec/operators/comma`](../operators/comma/README.md).

`sergey-shandar` directed its implementation in
[the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC)
before it began, and approved the design in
[#3075](https://github.com/functionalscript/functionalscript/pull/3075#issuecomment-6292543966),
as [DESIGN.md §12](../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

## Loose equality

From [`spec/operators/loose-equality`](../operators/loose-equality/README.md).

The language designer approved AST admission and deferred FJS support in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).
The [TODO](../todo/loose-equality.md) tracks semantics and lowering.

## Principles

From [`spec/principles`](../principles/README.md).

**Adopted:** the language designer, **sergey-shandar**, stated the principle that
`Number` and `String` are operators, not functions, in
[the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC),
the fixed set of operands included: "If we introduce a command as an
operator, like a language construction (e.g. `Number`, `+`, `*`) then we
require a specific set of arguments at compiler level. … So `Number` and
other complex objects, like `String` are operators, not functions."

## Numbers

From [`spec/values/numbers`](../values/numbers/README.md).

Explicit octal literals: the language designer `sergey-shandar` approved them in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12.

## Template literals

From [`spec/values/template-literals`](../values/template-literals/README.md).

`sergey-shandar` approved the untagged-template design in
[#2822](https://github.com/functionalscript/functionalscript/pull/2822#issuecomment-6106236760),
as [DESIGN.md §12](../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

The language designer `sergey-shandar` approved the hexadecimal and vertical-tab
increments in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

## Objects

From [`spec/values/objects`](../values/objects/README.md).

Computed keys: `sergey-shandar` approved the design in
[#2828](https://github.com/functionalscript/functionalscript/pull/2828#issuecomment-6111260970),
as [DESIGN.md §12](../../doc/DESIGN.md#new-language-features-start-with-a-todo)
requires.

## Optional chaining

From [`spec/property-access/optional-chaining`](../property-access/optional-chaining/README.md).

The behavior was added to the compiler and specification in
[#2660](https://github.com/functionalscript/functionalscript/pull/2660).
Its required explicit language-design approval is not recorded; the
[approval-process follow-up](../todo/2335-optional-chaining.md#authorization-and-approval)
remains open.
