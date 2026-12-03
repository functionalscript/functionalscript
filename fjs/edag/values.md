# EDAG values

A value has two forms. The interpreters, [Memo](host/memo/module.f.js) and
[Amnesia](host/amnesia/module.f.js), evaluate to
[host values](host/README.md) and answer `Result<Value, Value>`.
[`toEdag`](host/module.f.js) writes a host value out as an `EdagValue`,
the evaluated subset of [EDAG](README.md), which the linker and every
output read. Rust NaNVM keeps its native `Any` representation.

**EDAG interpretation** computes a value from code and reports success or
language failure through `Result`. **Writing out** turns that value into a
value graph. **Runtime compilation** converts that graph to ordinary runtime
values, including executable functions, with EDAG reflection erased. Invoking
those functions uses ordinary runtime returns and throws.

## Value forms

While it is evaluated, a value is the host's own
([type definitions](host/types.ts)):

| Value | Held as |
| --- | --- |
| `null`, boolean, number, string, bigint, `undefined` | itself |
| Array | a host array of values |
| Object | a host object of own enumerable properties, in the host's order |
| Function | a host function of no arguments that answers its description |

A function's description is what the written form holds of it: a closure's
`['=>', length, captures, body]` with host values as captures, a member of
a group, a built-in by its name, or a reference map with the host's map.
Calling the host function never runs the function; an interpreter reads the
description and evaluates the body.

Written out, a value uses the EDAG vocabulary
([type definitions](value/types.ts), [shape schema](value/module.f.js)):

| Form | Meaning |
| --- | --- |
| `null`, boolean, number, string, bigint | Primitive value, itself |
| `['undefined']` | Undefined value |
| `['[]', values]` | Array of `EdagValue`s, with spreads resolved |
| `['{}', properties]` | Own properties `[':', stringKey, EdagValue]` in language enumeration order |
| `['=>', length, slots, body]` | Function with evaluated captures and an unevaluated EDAG body |

Object keys are resolved strings, and duplicate definitions and spreads have
already taken effect. Function bodies may contain admitted expressions and
nested function creation; outside those bodies, the graph contains only the
value forms above. Fixed parameter lengths retain the approved 0–16 limit.

For example, interpreting `(a => b => a + b)(2)` and writing the answer
out produces:

```js
['=>', 1, [2], ['+', ['frame', 0], ['arg', 0]]]
```

The capture is a value; the addition is code for a later invocation.
Interpretation can construct new values, so the result need not be a subgraph
of its input.

## Construction and identity

`toEdag` writes normalized properties, closed values and function scope,
and keeps sharing by reference: a host array, object or function reached
twice is one node, and two that are equal and distinct are two. Its results
are valid closed EDAGs that backends can consume directly
within their supported profiles. Trust those invariants when consuming a VM
or compiler result. Immutable FJS construction guarantees acyclic containers;
no cycle preflight or repeated result-validation pipeline is needed.

An explicit boundary accepting EDAG supplied as FJS data checks constructible
errors in shape, metadata, bindings and scope while preserving sharing. The
existing [metadata](value/metadata/module.f.js),
[closure](value/closure/module.f.js), and [analysis](analysis/module.f.js)
checks serve those boundaries. Object normalization applies to evaluated data
and captures; object expressions inside bodies retain construction semantics.
The proposed public interpreter admission API
is tracked [separately](../compiler/todo/interpret-edag.md).

Both interpreters use the same host values and
[operation dispatcher](host/operations/module.f.js), with their own
[execution models](execution-models.md). Memo reuses a shared computation
within one invocation and starts fresh on the next. Amnesia recomputes each
edge except caller-established nodes. Neither interns equal-looking values.

Identity is the host's reference. The one exception is a member of a
function group, which is its group and its index: two host functions may
stand for one member, so equality asks
[`same`](host/semantics/module.f.js) where the host says two functions
differ.

Repeated references to a function reuse its value. Distinct function
values are distinct over the body code they were made from: two
functions made by one arrow share it, and construction copies nothing. An
executor keeps nothing under a body's nodes beyond one invocation, so the
sharing is not observable there. What reads sharing by node identity, the
analysis and every writer behind it, cannot take one node under two
functions, so a value is given bodies of its own first
([`ownBodies`](value/function/module.f.js)): a copy for each function,
retaining sharing within each copy. Evaluated captures stay outside that
copy and are answered once. A captured array survives calls; an
array constructed in a function body is fresh per call. Captures remain behind
frame reads, so compiling a value does not move their allocation into the body.
Execution-model selection belongs to the executor, not persisted metadata.

## Operations and failures

Arguments, rest arrays, captures, cached values, results and thrown payloads
are all host values. The host answers what it answers as the language does:
truthiness, `typeof`, building an array or an object, a read of own data.
The [modules](host/README.md) implement the rest: calls, equality, coercion
and admitted built-ins. Methods invoke callbacks through the selected
interpreter.

`ok(value)` is success; `error(value)` is a language failure. An operation's
own implicit failure, such as a nullish property read, a noncallable invocation
or bigint division by zero, returns `error(undefined)`. Explicit `throw`
returns its evaluated operand as the payload. Operand and callback failures
propagate unchanged, including container and function identities. Lazy
operations demand only selected operands. This is the evaluator protocol,
consistent with [failure equivalence](../../spec/principles/README.md#failure-is-one-outcome);
it adds no source-level catch or throw-inspection feature.

A call in tail position of an invocation — a bare `()` or `?.()`, or the
last call step of a chain, whose callee is a function with a body, where
the body's value would be the call's: at the body's root, in an arm of a
`?:` there, as the last operand of a `,` or the right operand of `&&`, `||`
or `??` there, and so on through those positions — is prepared and left for
the executor, [`host/call`](host/call/module.f.js)'s `Call`, rather than
made inside the invocation; the executor makes it in the invocation's place,
one after the other, so a chain of tail calls however long holds one set of
host frames. A body's outcome is therefore a value, a throw, or such a call.
Each call made this way is a fresh invocation with its own bindings and
state, as the recursion's was, so nothing a program observes changes: a
function that iterates by calling itself last runs in constant host stack,
as [shared tail-loop lowering](to_fast/README.md#tail-call-eligibility) does
for eligible self-calls in emitted code. A built-in method is answered as a value, as every other
operation is.

Admission, loading and output diagnostics have their own channels. Host
resource exhaustion is a deferred boundary described below, not a promised
language failure.

Direct and indirect function-to-string conversion uses the total shared
EDAG renderer with capture-slot names. This renders code, not captured values.
Checked `tryFunctionText`, partial source serialization, and the ordinary
host's function-text exception have distinct contracts in
[function-text.md](function-text.md).

## Module initialization

An unresolved module contains imports and an initializer EDAG. Constructing it
does not execute initialization. The compiler's
[`interpret`](../compiler/transpiler/module.f.js) resolves dependencies to
their export objects, host values while modules load, runs each module's
initializer with memo, and writes the entry module's exports out:

```text
source -> imports + initializer EDAG
       -> resolve dependency exports -> interpret initializer
       -> precompute the export object
       -> toEdag: module-export EdagValue, or the failure
```

Successful initialization produces the complete named/default export object,
cached per module. Each is [precomputed](host/precompute/module.f.js) as it
completes: what its functions compute the same way in every call is
evaluated once. All required initialization runs, including otherwise-unused
imports and declarations that can fail. A failure stops loading and retains
its payload and source path. Parse and loading errors remain
distinct from language failures.

After success, only the returned values, captures and code need to be saved
or compiled. Unreachable initialization machinery drops out without requiring
function-body specialization or pruning captured object fields. This provides
the code/data representation for metaprogramming; new source-level APIs still
need their own [proposal](../compiler/todo/047-compiler-meta-programming.md).

## Runtime compilation

[`toUnknown`](value/to_unknown/module.f.js) has type
`(value: EdagValue) => Effect<CompileValue, unknown, IoChannel>`. Here `unknown`
means an ordinary FJS runtime value with reflection erased: primitives and
containers become ordinary data, and functions become callables
that expose no EDAG. It is a conversion, not just a type widening.

Converted functions accept ordinary values and callbacks, return ordinary
values, and use the target runtime's failure behavior. For example, compiling
`f => f(1)` invokes its supplied callback directly, without requiring that
callback's EDAG. Captures and repeated references retain identity, and each
conversion builds fresh containers and functions. No reverse admission,
function registry, or recovery of the original EDAG is implied.

Data-only graphs use the synchronous `toData` converter without a host
operation. Callable graphs request `compileValue` with a generated factory
module. The [JavaScript handler](value/to_unknown/module.mjs) loads its code
and calls the factory once per conversion; cached code does not cache values.
It wraps the result before returning asynchronously, preserving an ordinary
callable `then` property as data. Loading failures and unavailable operations
use `IoChannel`, separate from language results inside an interpreter.

The compiler's `transpile` composes `interpret` with `toUnknown`, returning
the complete ordinary runtime value. Runners supply the target compilation
handler for callable results. JSON/DataJS outputs use `toData` and their own
representability rules: a valid function value can still be refused by a data
output. Output refusals name the output; initialization failures name the source.

The [JavaScript value emitter](../compiler/serializer/value/module.f.js)
provides `stringify` for a default-exported value and `factoryStringify` for
a default-exported construction function. It accepts primitive, repeated and
unused evaluated capture slots, preserving positions and allocation lifetimes.
It follows the JavaScript/memo profile and may emit JavaScript beyond the
current FJS parser. The separate source writer's `tryStringify` preserves a
structural source round trip and can refuse those captures.

The existing [Rust emitter](../compiler/rust/module.f.js) accepts `EdagValue`
directly as an EDAG subset and emits native value construction and function
bodies. Both backends preserve their supported result-graph profile:
primitives, containers, nested captures, distinct closures, shared identity,
fresh invocation values, lazy branches and explicit throws. Rust retains its
output refusals, including shared computations without an eager binding
scope; the value representation does not expand backend capabilities.

The [interpreted capture fixture](../nanvm/values/module.f.js) is checked by
pure interpreter proofs, JavaScript runtime proofs, and
[native Rust tests](../../nanvm/harness/tests/values.rs). Additional emitter,
conversion and initializer proofs live beside their APIs.

## Scope and deferred work

Both interpreters evaluate to host values, and a value that leaves them
for a linker or an output is written out first.
Host JavaScript, effect interpreters, FSM runners, and Rust NaNVM's `Any` are
outside this contract. [Native callable/EDAG association](../compiler/todo/associate-edag-with-functions.md)
is separate from runtime conversion's intentional reflection erasure.

Explicit computation and allocation make future time and memory accounting
possible, including work inside costly operations. [Resource limits](../compiler/todo/bound-edag-interpreter-resources.md)
remain deferred; this contract adds no budget or stopped-outcome API.
Host [string](host/method/todo/string-allocation-failures.md) and
[BigInt](host/primitive/todo/bigint-allocation-failures.md) capacity failures
can still escape the result channel. Public admission, native
self-hosting prerequisites and broader backend support remain separately
tracked work.
