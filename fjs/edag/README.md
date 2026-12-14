# EDAG

An **e**xpression **DAG** — the canonical data representation of a function
body. A body is a single root expression node; a shared subexpression is one
node referenced from several places, not a copy — sharing is observable
(`{} === {}` is `false`), so it is part of the function's meaning, not a
serialization trick. Evaluation memoizes every node by identity within one
invocation — shared nodes evaluate once, per the baseline in
[edag-stage1-discussion.md](../../todo/edag-stage1-discussion.md), and each
call starts fresh, per the per-invocation memo scope in
[interpret-edag.md](../compiler/todo/interpret-edag.md). There is no normal form: a function's hash is the
structural identity of its graph as written, the name-erased source.
Lowering rules make agreed-on spellings coincide; hash equality does not
decide semantic equivalence. The schema in [module.f.js](module.f.js) owns
node kinds and operand shapes independently of its producers and executors.
The [FunctionalScript](../compiler/) compiler lowers parsed modules to EDAG
([compile-modules-to-edag.md](../compiler/todo/compile-modules-to-edag.md));
the interpreter and Rust code generation execute it. Value conversion reuses
the compiler serializer's function-text renderer.

## Map of this directory

|Module                                |Holds                                                                    |
|--------------------------------------|-------------------------------------------------------------------------|
|[`.`](module.f.js)                   |the schema: every node kind and its operands                              |
|[`value`](value/README.md)            |the form a value is written out in, and the checks of supplied data      |
|[`host`](host/README.md)              |what a graph evaluates to, every operation on it, and the interpreters   |
|[`analysis`](analysis/README.md)      |one table of a graph's nodes, scopes and shared entries                  |
|[`sharing`](sharing/README.md)        |which nodes are reached from more than one place                         |
|[`loop`](loop/README.md)              |recognizing a self-call that every writer spells as a loop               |
|[`from_fast`](from_fast/README.md), [`to_fast`](to_fast/README.md)|converting from and to the Foundation AST    |
|[`rust`](rust/README.md)              |admitting a graph into the Rust writer                                   |

The demo on this page compiles a module you type, shows its graph as
`fjs compile` writes it, and runs it with both interpreters, so the one place
they differ, a shared object's identity, can be seen.

## Values and evaluation

[`value`](value/module.f.js) defines the evaluated-value subset's type and
shape schema: data and functions with evaluated captures and unevaluated
bodies. It is the form a value is written out in, which the linker and
every output read; [EDAG values](values.md) records the construction,
identity, failure and runtime-compilation contracts.
[`validateMetadata`](value/metadata/module.f.js) checks unique, correctly
ordered object keys in evaluated data and captures,
preserving value identity.
[`validateClosure`](value/closure/module.f.js) checks closure bindings,
function-body scopes and function lengths, including nested function creation,
and also preserves value identity. These checks require shape-checked FJS data
and serve explicit boundaries accepting EDAG supplied as data. What `toEdag`
writes keeps the value invariants by construction, without revalidating every result.
FJS data is acyclic by construction, so it needs no cycle preflight.

Both FJS interpreters evaluate to [host values](host/README.md) and return
language results as `Result<Value, Value>`: a primitive, an array and an
object are the host's own, `undefined` included, and a function is a host
function answering its description. An operation's own implicit failure,
such as calling a non-function or dividing a bigint by zero, returns
`error(undefined)`. An explicit `throw` returns its evaluated operand as
the error payload. Failures from operands and invoked callbacks propagate
unchanged, retaining container and callable identities. Module initialization
preserves that payload alongside its source path; admission and loading
diagnostics keep their separate channels. The [joint interpreter
proofs](host/memo/proof.f.js) exercise actual throwing callbacks through array
methods and an enclosing operand; [compiler proofs](../compiler/transpiler/proof.f.js)
cover direct and imported module initialization.

Much needs no module, because the host answers as the language does:
truthiness and `typeof`, building an array or an object, an object's key
order, a read of own data, and `at` and `slice`.

[`host/semantics`](host/semantics/module.f.js) compares values. Identity is
the host's, with one exception: a member of a function group is its group
and its index, since two host functions may stand for one member. So `===`,
SameValue and ordered equality are `same`, `is` and `structEq`, which ask
the host first and compare two functions' descriptions only where it says
they differ. Its `unary` table supplies `!` and `typeof`; its `binary`
table supplies `===` and `!==`. Both tables accept evaluated values and
return `Result` successes. Callers own operand evaluation and failure
propagation.

Sequencing, `throw` and the choice of a conditional's arm belong to
[`host/operations`](host/operations/module.f.js), with operand evaluation:
evaluating operands in order and stopping at the first failure. Executor
state belongs to the invocation/cache layer.

[`host/spread`](host/spread/module.f.js) says what a spread contributes. An
array literal and an argument list take the elements of an array, as they
are, and of a string, by code point; a non-iterable spread returns
`error(undefined)`. An object literal takes the own enumerable properties
of an object, an array and a string, and nothing from any other value.
Construction is the host's: a fresh array of the elements, and
`Object.fromEntries` of the properties, which keeps a key's first place and
takes its last value. Key coercion belongs to the operation layer.

A function value is made over the body graph it was given, so two made by
one arrow share it, and it retains its captures' identities. Body code
stays unevaluated. Written out,
[`value/function`](value/function/module.f.js)'s `ownBodies` gives each
function of a value a fresh copy of its body, including nested function
templates, while sharing within that graph is preserved; a value goes
through it before it is analysed or written. Captured values stay outside
the copy. Memo's `invoke` interprets the retained body with a fresh
invocation cache.

[`host/call`](host/call/module.f.js) prepares bare calls. It takes an
evaluated callee and arguments, spreads resolved, binds missing fixed
arguments to `undefined` and creates a fresh rest array per call. A
non-function fails with `undefined`. An executor callback receives the
original function and its fixed/rest bindings and owns body evaluation and
invocation state. A call in tail position of a body is prepared and left
for the executor, which makes it in the invocation's place
([values.md](values.md#operations-and-failures)); `invoker` builds that
callback, the loop over the calls a body leaves, from a body evaluator.
The memo interpreter threads its immutable cache around these stateless helpers.

[`host/property`](host/property/module.f.js) reads resolved string keys,
preserving stored field and element identities. An object answers its own
enumerable properties, an array its elements and `length`, a string its
UTF-16 code units and `length`, and a function its declared `length`.
Missing properties read `undefined` and nullish receivers fail; nothing is
read through a prototype. A call of the `entry` helper reads the value of
the enumerable own property, or `undefined`, so an array's or a string's
elements and never a `length`, and nothing of a function; a call of the
`hasEntry` helper answers its presence.
Callers own operand evaluation order, key resolution and source-name
admission. Memo connects these reads to chains and to the helper's calls;
[`host/method`](host/method/module.f.js) dispatches admitted built-ins, with
array callbacks in [`host/array_method`](host/array_method/module.f.js).
Its `hasMethod` query shares the call resolver: it reads the
property first, retains own-field shadowing and then asks whether the resolved
member is present. Presence does not imply callable: an own `0` is present,
while own null or undefined is absent. For an admitted built-in name with no
own field, the runtime's answer is present unless it is undefined, with native
fallback where the executor supplies one. Resolution failures propagate before
any subsequent argument work. The query itself invokes no argument-stage body.

[`host/convert`](host/convert/module.f.js) supplies primitive conversion.
A primitive is itself. An ordinary object tries `valueOf` and `toString` in
the hint's order; own methods shadow stock behavior, including noncallable
values, and the first primitive result or failure returns unchanged. An
array joins its elements with a resolved separator, a nullish one as empty
text, preserving the first failure. A function has the text of the shared
function-text renderer in both interpreters; a static function, the
built-in and not its body, answers the NativeFunction text of its name.
Abstract ToNumber rejects bigint; ToNumeric preserves it.

[`compiler/transpiler.interpret`](../compiler/transpiler/module.f.js) uses memo
to evaluate each module with its dependencies' export objects, and writes
the result out with [`toEdag`](host/module.f.js).
[Runtime compilation](values.md#runtime-compilation) converts what is
written, including evaluated closures, through the target backend.

[`host/primitive`](host/primitive/module.f.js) supplies the operator tables
over primitives. In `unary`, `+` fails on bigint, `-` and `~`
preserve bigint, and explicit `Number` converts it. Its `binary` table supplies
`+`, `-`, `*`, `/`, `%`, `**`, `&`, `|`, `^`, `<<`, `>>` and `>>>`.
Addition concatenates when either primitive is a string; otherwise arithmetic
preserves the numeric type. Bitwise operations use signed 32-bit numbers or
exact bigints, except `>>>`, which returns an unsigned 32-bit number and fails
on bigint. Number shift counts wrap modulo 32; negative bigint counts reverse
the shift direction. Mixed number/bigint operands, bigint zero divisors and
negative bigint exponents fail with `undefined`. Its `relational` table
supplies `<`, `<=`, `>` and `>=`: two strings compare by UTF-16 code unit,
mixed number/bigint comparisons preserve numeric value, and bigint/string
comparisons parse the string as an integer. NaN, `undefined` and invalid
bigint/string comparisons succeed with false. Every table returns `Result`
values. Callers own operand evaluation and conversion of containers and
functions to primitives, using the number hint for ordinary objects,
addition's default conversion included.

The array and string method dispatchers convert an index with `toNumber`
before the host's `at` or `slice` sees it, so a bigint index fails there,
once.

The shared [serializer](../compiler/serializer/module.f.js) exposes
`functionText(analysis, index): string` for a function whose analysis and body
bindings are already established. It renders every admitted body without
repeating admission; `tryFunctionText` remains the checked raw-expression entry
and returns `Result<string, string>` for admission failures. Both preserve
capture-slot names and allow unused slots, including in nested functions.
Existing canonical text stays unchanged. Bodies the source writer cannot
reconstruct use general JavaScript expression text, with invocation-local lazy
memo cells preserving shared nodes, lazy branches and nested captures. The
emitted text may use local mutation; its FJS renderer is immutable.

This is code-only function text, used by both interpreters' direct and indirect value
conversion. It does not save captured values or implement callable runtime
compilation. Source serialization with `tryStringify` remains partial and
requires every slot to survive its structural round trip.

[`value/to_unknown`](value/to_unknown/module.f.js) exposes
`toUnknown(value): Effect<CompileValue, unknown, IoChannel>`. Data-only graphs
materialize without a host operation. Callable graphs request `compileValue`
with a generated construction module, and a runner can provide the
[`javascriptOperationMap`](value/to_unknown/module.mjs). For example,
`asyncRun(javascriptOperationMap)(toUnknown(value))` returns an ordinary runtime
value inside a `Result`, including functions that accept ordinary callbacks.
Partial runners report an unavailable operation through the standard effect
error channel; loading failures use that same channel.

Each conversion creates fresh containers and functions while preserving sharing
inside the result. The host loads a factory module and calls the factory once
per conversion, so cached code never caches a converted value. The `Result`
wrapper also prevents asynchronous loading from interpreting a value's own
callable `then` property. `toData` is the synchronous data-only converter; it
continues to refuse functions for consumers that require data.

[`compiler/serializer/value`](../compiler/serializer/value/module.f.js) emits
closed value graphs as JavaScript modules, including executable functions with
their evaluated captures. Its `stringify` API preserves shared data and function
references under the JavaScript/memo profile; calls have fresh body allocations
and can accept ordinary runtime callbacks. The generated module exports the
complete runtime value as its default. Its `factoryStringify` variant wraps the
same construction in a default-exported factory for runtime loading. This
value-emission contract does not require the FJS source parser to reconstruct
the original graph.

"No normal form" is a statement about the module as a whole, not a licence for
each node kind to admit several spellings of one thing. Where a set of
spellings *can* be cut down to one in the schema, it is: [Chains](#chains) is
the worked case, where four node kinds and three continuation types replace a
flat array of steps that admitted four families of duplicates, and the
uniqueness is structural — the wrong shapes are unspellable rather than
rejected by a validation pass a producer has to remember to run.

The shape is defined once, as an [RTTI](../rtti/) schema in
[module.f.js](module.f.js) — the specification of record, checkable at
runtime with `validate(exp)` (shape only — see Caveats). [types.ts](types.ts) carries the same shape at
the type level, pinned against the schema with `Assert<Check<...>>` so the
two cannot drift. Every tuple in the schema is closed — none of them says
`open`, which is what an rtti tuple needs to admit more than it declares — so
the static tuples and the runtime ones agree exactly, an exact-length
[TupleTs](../rtti/ts/types.ts) rendering over an exact-length set.
[proof.f.js](proof.f.js) pins what the schema accepts and rejects, node
kind by node kind — validation behavior, not execution semantics — with
`comma` pinned by the compiler that emits it, `fjs/compiler/edag`. Its `ownJs` and
`chainsJs` sections are the exception that proves the rule: they run the JS
whose behavior the nodes are built around, which is how those semantics were
pinned before anything executed an EDAG. [amnesia](host/amnesia/README.md) now
does — a tree-walking evaluator for testing the semantics, and deliberately
not a VM to run FunctionalScript on — over the shared
[operations](host/operations/module.f.js), parameterized by how an
operand is evaluated, how one in tail position is, and which interpreter
invokes a function. Both Amnesia
and memo return `Result<Value, Value>` of host values, each making the calls a body
leaves in tail position in the invocation's place; their different reuse
policies are preserved. [Module initialization](values.md#module-initialization) uses
memo with its dependencies' export objects.
[analysis](analysis/module.f.js) reads
a graph into one table — every operation node once, in walk order, its
operands by index, its scope, and which entries are shared — so that a
writer can hoist what is shared and an executor can cache it without a
structure keyed by node identity. `analysis` merges two equal nodes of one
scope into one entry; `identityAnalysis` keeps every node its own, its
shared entries the ones [`sharing`](sharing/module.f.js) counts by node
identity, which is the table the FunctionalScript writer writes from and
the compiler evaluates by. It returns `Result<Analysis, string>`:
a structural failure, a noncanonical function length, returns a
diagnostic. A node reached from two function scopes is a node of each,
with an entry in each. Complete executable
graphs compose the result with `checked` to check their invocation bindings.
It returns the same analysis on success or an invocation-binding diagnostic;
an optional function index limits the check to that function and its nested bodies.
`operandsOf(node)` lists every operand in written order, preserving primitives,
repeated occurrences and reference identity. It includes lazy positions and a
function's captures followed by its body. The serializer uses the same helper,
keeping only captures when walking a function in its enclosing scope.
`itemOperand(item)` unwraps a spread or returns a plain operand unchanged;
analysis and the serializer share it for array items and call arguments.
[memo](host/memo/module.f.js) is that
interpreter: it returns `Result<Value, Value>`, evaluating every shared
entry once per invocation with an immutable cache. Functions retain their
bodies and evaluated captures; calling a function value's host function
answers its description and never runs it.
Conversion of value graphs to ordinary FJS/JS values is **runtime compilation**,
separate from **EDAG interpretation**. The broader identity and memoization
choices, including JS-compatible executors, global memoization, and the CAVM,
are compared in [execution-models.md](execution-models.md).

## Literal descriptions

`fromValue(other)(value)` in [module.f.js](module.f.js) encodes a typed
`Plain<F>` description as an EDAG expression. Primitive leaves stay primitive;
`undefined`, arrays and objects become literal nodes. Object members follow
enumeration order and retain explicitly present `undefined` values. Every
occurrence gets fresh nodes, including repeated input containers.

The `other` hook translates function leaves into expressions and can supply
shared nodes. The [NaNVM corpus](../nanvm/module.f.js) uses it for its function
markers and explicit shared references. JSON imports use the same encoder
with no function leaves. This conversion describes literals; it does not
recover the code or identity of runtime values after reflection is erased.

## Nodes

A node is a primitive or a tagged tuple `[tag, ...operands]`. In the schema
and the type-level API, operation nodes are grouped by their `exp`-operand
count — `op0` (`undefined`, `args`, `rest`), `op1` (unary), `op2` (binary),
`op3` (the conditional), and `op12` for the two tags legal at both of the
first two counts (`+`, `-`)
— not by semantic category. The one exception is `logical`, the lazy binary
operators `&&`, `||` and `??`: a node type of its own rather than members of
`op2`, so that a consumer dispatching on the eager binary operators has to
decide about their laziness rather than remember a list. The four chain nodes follow a different rule and
are their own kinds, because what distinguishes them is the hidden control
flow they own rather than how many operands they take; see
[Chains](#chains). This table is an overview; the contract of
record for each node is the JSDoc in [module.f.js](module.f.js) — on the
node's export and, for the operations, on the `op0Id`/`op1Id`/`op2Id`/`op12Id`/`op3Id`/`logicalId`
vocabularies.

| form | meaning |
|---|---|
| `null`, `boolean`, `number`, `string`, `bigint` | itself |
| `['undefined']` | `undefined` — tagged, because a bare `undefined` is indistinguishable from a missing tuple position |
| `['[]', items[]]`, each an `exp` or a `spread` | array literal; `[a, ...b]` splices `b`'s elements in at that position |
| `['{}', properties[]]`, each `[':', key, value]` or a `spread` | object literal; ordered entries applied in written order, duplicates allowed with the later winning; the key is an `exp`, one form for `a:`, `"a":`, and computed `[exp]:` keys; the `:` descriptor is a structural operand, not a node — only its key and value are; `{...a}` splices `a`'s own properties in at that position |
| `['...', exp]` | spread — only valid as an `items`/`properties` entry above, never a top-level `Exp` |
| `['args']` | unresolved module imports, in import order |
| `['arg', N]` | parameter `N` of the invocation of the owning function: its argument, `undefined` where the call passed fewer, or the default an `option` gives it. In a function with an `option`, `N` is below `length + option.length`; in one without, below 16, the limit on a `length`, and may be at or past the function's own `length` |
| `['rest']` | the invocation's rest array: the arguments after the first `length`, and after the optional ones where the function has an `option` |
| `['self']` | the owning function itself, as a value, the same every read: recursion is `['()', ['self'], args]`, and a nested function captures its parent's `self` as a slot |
| `['entry']` | the language's `entry` helper, as a value: a function of `length` `2` capturing nothing, fresh where it is established as every `=>` is, whose call `['()', ['entry'], [a, b]]` reads the enumerable own property `b` names of `a`: its value, or `undefined` where there is none |
| `['hasEntry']` | the `hasEntry` helper beside it, the same function but for its answer: `['()', ['hasEntry'], [a, b]]` is whether the enumerable own property is there, `true` for one holding `undefined` ([spec: entry](../../spec/property-access/entries/README.md)) |
| `['slice']`, `['charCodeAt']` | an intrinsic, as a value: the helper calling a member function no body defines, `(s, a, b) => s.slice(a, b)` recognized whole, a function of its helper's `length`, `3` for `slice`, capturing nothing, fresh where it is established as `entry` is, whose call `['()', ['slice'], [s, a, b]]` is the member call `s.slice(a, b)` as an executor answers it with no runtime — the receiver's own property, else the native, else the `TypeError` — so the runtime's bodies reach a native without naming what the runtime defines (`intrinsics`; [`fjs/js/intrinsic`](../js/intrinsic/module.f.js)) |
| `['Object.is']`, `['Object.entries']`, `['Object.keys']`, `['Object.values']`, `['Object.fromEntries']`, `['Number.isInteger']`, `['Number.isSafeInteger']`, `['Number.isNaN']`, `['Number.isFinite']` | a static function, as a value, its tag its path's keys joined by `.` (`staticIds`): the built-in, identified by its name, so the node is its own value, `===` compares the tags, and `String` spells its name's NativeFunction text (`staticText`); capturing nothing, called as any function is, `['()', ['Object.is'], [a, b]]`, its call and its `length` answered by the body the runtime's `static` function answers for the id, `runtime.static('Object.is')`, the id a path [`fjs/js/static`](../js/static/module.f.js) admits joined by `.` — but `Object.entries`, which no body defines and every executor binds natively ([`./value/entries`](./host/property/module.f.js)). One function, as in JavaScript, not fresh where it is established: two occurrences merge, and every read is the same function. An executor with no binding for it fails rather than answer |
| `['group', slots[], functions[]]` | one shared capture frame and the members' `[length, body]` pairs in declaration order, `[length, body, option[]]` for a member with optional parameters, as `=>` has them. Each body has its own invocation scope. A group has at least two members and only a function projection may consume it |
| `['fn', group, index]` | the function at the zero-based index of the group. Its identity is the group and index |
| `['self', index]` | the member at that index of the current body's group |
| `['=>', length, slots[], body]`, `['=>', length, slots[], body, option[]]` | function; integer length metadata, the slots of its frame — each an `exp` evaluated in the enclosing scope, `[]` for no captures — the invocation-scope body, and, for a function with optional parameters, the default of each: `option[k]` is parameter `length + k`'s, an `exp` of the invocation ([optional parameters](#optional-parameters)) |
| `['frame', N]` | slot `N` of the owning function's captured frame |
| `['()', exp, items[]]` | call with no receiver, `exp(…)` over the argument list `items[]` — see [Chains](#chains) |
| `['.', exp, index]`, `['.', exp, index, propertyLambda]` | property access `exp0[exp1]`, owning whatever its receiver is used for |
| `['memberPresent', exp, index]` | internal member-resolution query: establish the receiver, then the existing string/number index or explicit `Number` conversion, then answer the member-call presence guard or propagate lookup failure; retain the receiver/key for a subsequent member call |
| `['?.', exp, index]`, `['?.', exp, index, optionPropertyLambda]` | optional property access `exp0?.[exp1]`, owning the rest of its optional region |
| `['?.()', exp, items[]]`, `['?.()', exp, items[], optionLambda]` | optional call `exp?.(…)`, likewise |
| `['\|()', items[], k?]`, `['\|.', index, k?]`, `['\|?.()', items[], k?]`, `['\|!()', items[]]` | a chain step and, where the chain continues, its continuation — only valid in the continuation operand of a node above, or of another step |
| `[',', exps]` | comma: establish all operands, take the value of the last |
| `[id, exp]` | unary operation, `id` one of `String` `Number` `Boolean` `BigInt` `!` `~` `typeof` `throw`. `Boolean` establishes its operand and invokes the [common runtime](../js/runtime/README.md)'s `Boolean` body, `value => !!value`. `throw` establishes its operand and fails with it as the thrown value, so it is the one node that never has a value |
| `[id, exp, exp]` | binary operation, `id` one of `===` `!==` `>` `>=` `<` `<=` `*` `/` `%` `**` `&` `\|` `^` `<<` `>>` `>>>` |
| `[id, exp]`, `[id, exp, exp]` | `id` one of `+` `-`: unary plus or negation, addition or subtraction — one tag at two arities, the node's length deciding, as a chain step's does; unary `+` is JS's and throws on a bigint where `Number` converts |
| `['&&', exp, exp]`, `['\|\|', exp, exp]`, `['??', exp, exp]` | logical operation: the left operand, then the right only where the left does not decide — `&&` where `ToBoolean` of the left is `true`, `\|\|` where it is `false`, `??` where the left is `null` or `undefined`; otherwise the result is the left value itself, identity included, and the right operand is never established |
| `['?:', exp, exp, exp]` | conditional: the condition, then exactly one arm — the one `ToBoolean` selects; the other is never established |
| `['instanceof', exp, constructor]` | instance check, `x instanceof Array`: `true` of an array, `false` of every other value, never throws; `constructor` is a *name* from a closed list — `'Array'` alone today, not an operand — since no global is a value here. A reader walking operands generically needs an arm for it, or walks the name as a string literal |
| `['in', key, exp]` | entry check, `"key" in x`: whether an object, an array or a function owns an enumerable entry under `key`, one holding `undefined` included, or the `length` an array and a function own; a throw for `null`, `undefined` and every primitive. `key` is a *spelling*, a string literal the compiler admitted — one naming no property a built-in prototype gives a value, `length` aside, so the own-property answer is JavaScript's — never evaluated, so a generic reader needs an arm for it as for `instanceof`. The answer is the runtime's body, `runtime.in(key, x)` ([spec: the `in` record](../../spec/todo/2346-in-operator.md)), which an executor calls, or substitutes natively |
| `['tryFold', step, complete, source, initial]` | Evaluates `step`, `complete`, `source`, and `initial` in that order, then calls `runtime.tryFold` with those values. A missing runtime binding fails at that point. Starting from `initial`, each `step(item, state)` returns either `[false, nextState]` to continue or `[true, result]` to return immediately. Exhaustion returns `complete(state)`. |

Where a form is listed twice above, the two are the node's arities: the
shorter one ends the chain and the longer one hands it on, and the schema is
their union. A `k?` in the step row says the same thing one level down. That
is the whole of how a chain ends — there is no terminator value, so `null` in
a continuation position is simply not one of these forms.

A `[]` suffix in the form column marks an operand that is an array of the
named schema, not one of it: `['[]', items[]]` holds a whole array of
`items`, a call's `items[]` is the same list, `exps` is likewise `exp[]`,
and a function's `slots[]` is the same
`exp[]` — an array of slots, not a node evaluating to one, so that a slot
read has a count to be checked against and no spread can leave that count
unknown. The distinction is easy to lose in
prose and load-bearing in the schema — a single element where the array
belongs still validates plenty of values, just the wrong ones.

`instanceof` carries its constructor as a name beside the tag rather than
being one unary tag per constructor (`isArray`, then `isSet`, `isRegExp`),
and that is the language designer's decision, settled: if we plan to add
more types, like `Set` or `RegExp` — none is approved yet — then under
this shape each is a name added to one list where a tag per constructor
is a new arm in every consumer that dispatches on tags; JavaScript has no
`isSet` or `isRegExp` — `Array.isArray` exists for cross-realm arrays
alone, and `x instanceof Set` is the one spelling — so the node reads as
the source does; the two walker
arms are its whole cost, paid once and pinned by proof; and the EDAG is a
data format, so a unary shape landed first would have to live beside this
one forever or be replaced in every module ever compiled, a breaking change
that choosing the shape while no node exists is not.

**Why an array operand rather than a variadic tail.** `['[]', [a, b]]`
rather than `['[]', a, b]`, and the same one position further in for
`['{}', …]`. An rtti `Tuple` pins one schema per position, so "this literal
tag, then any number of further positions, all matching this one schema" is
not spellable inline in a bigger `Const` tuple; `array`/`record` say exactly
that, but only as their own single operand. Growing the `Type` ADT to admit
a fixed prefix followed by a homogeneous rest has no other consumer here, so
the array operand is the decided representation rather than a stand-in for a
flat one — [`todo/edag-stage1-discussion.md`](../../todo/edag-stage1-discussion.md)
writes the same shape.

A continuation is **not** an array. It is one step holding the next
continuation, so a chain is a linked list whose link type changes as it goes —
which link type is legal where is the whole of [Chains](#chains) below. The
list ends by **arity**: the step or node that ends it is simply the shorter
tuple, with no continuation operand at all, which is why every kind that can
end is a union of its two closed lengths.

Function `length`, `arg` indices and `frame` indices satisfy
`Number.isInteger(n) && n >= 0 && !Object.is(n, -0)`. An `arg` index also
requires `N < 16`, the limit on a `length`, whatever the owning function's
own, and a `frame` index `N < slots.length` of the owning function — the
analysis refuses either. An argument the call did not pass reads
`undefined`. They are metadata, not
operand nodes. Missing fixed arguments bind to `undefined`; rest begins at
`length`, after the [optional parameters](#optional-parameters) where the
function has them, has stable identity within a call, and is fresh between
calls.
`arg`, `rest`, `frame` and `self` require a function scope; `args` is only a
module binding. `self` is the function whose body holds it, the innermost one,
so a nested function reaches its parent's through a slot holding `['self']`,
evaluated in the parent's scope. Frames retain their enclosing scope, including for nested captures:
`['frame', N]` reads the frame of the function whose body holds it, and the
slots of `=>` are evaluated in the scope around that function, so a nested
capture is a slot holding a read of the parent's slot.

### Optional parameters

A function has `length` parameters, then one for each entry of its
`option`, then the rest. `(a, b = 42, ...r) => [a, b, r]` is
`['=>', 1, [], ['[]', [['arg', 0], ['arg', 1], ['rest']]], [42]]`.

**A default follows JavaScript's rules.** At a call, before the body and in
order, parameter `length + k` is its argument where that is not
`undefined`, and the value of `option[k]`, evaluated then, where it is — a
missing argument and an explicit `undefined` alike, `null` not. This
happens whether or not the body reads the parameter, and the failure of an
entry is the call's. The body reads the parameter as `['arg', length + k]`,
the default already taken, and holds no test; `['rest']` is the arguments
after the optional ones.

**An entry is a scope of its own**, as the body is and as a default is in
JavaScript, which gives the parameters a scope the body's declarations are
not in. A node an entry and the body both reach is a node of each,
evaluated once for each, and two entries share none either: the
[analysis](./analysis/README.md) gives such a node one table entry for
each scope, as it does a node under two functions. An entry reads the
frame and `self` as the body does, and the parameters before its own: in
`option[k]` an `['arg', M]` requires `M < length + k`, and a `['rest']` is
refused, since JavaScript has bound neither yet. In the body of a function
with an `option` an `['arg', N]` requires `N < length + option.length`.

An `option` is never empty — a function with no optional parameter is the
four elements, and a group member the two — and `length + option.length` is
at most 16. A parameter after the first default that has none of its own
takes the entry `['undefined']`.

Both interpreters take the entries at a call. The writers do not yet:
[`to_fast`](./to_fast/module.f.js) refuses a graph that holds an `option`,
[`precompute`](./host/precompute/module.f.js) leaves such a function as it
is, and loop recovery keeps its recursion
([optional parameters](./todo/optional-parameters.md)).

This format replaces `['=>', frame, body]` and the later
`['=>', length, frame, body]` whose `frame` was a general `exp` — an array
literal, or `null` for no captures — and `['frame', N]` replaces the bare
`['frame']` binding and the `['.', ['frame'], N]` read over it. Recompile
source or migrate function-owned `args` to `rest` and insert length `0`;
retain module import `args`, including in module-level slots. Old tuples
are rejected rather than reinterpreted, with one corner the two encodings
share: an old array-literal frame, `['[]', items]`, reads under this format
as two slots, the string `'[]'` and `items`, wherever `items` itself spells
a node — which takes a string in its first position, so a frame the
compiler built, whose slots are all nodes, never does. A graph in that corner
validates as two slots and is not refused; its body's reads of the old
frame, `['.', ['frame'], N]`, still are, so only a frame no read reached is
ever reinterpreted. Earlier positive-arity/full-argument experiments have no
general lossless migration to this format.

A function's `length` is at most 16, the language's limit: `checked`
refuses a larger one. Both Amnesia and memo read length and fixed/rest
bindings from a function's description, without an arrow factory. Their function
text uses the total shared renderer described above. Callable runtime
compilation uses the [explicit conversion boundary](values.md#runtime-compilation); the broader
default-text contract is recorded in
[the parameter plan](../../spec/todo/3120-parameters.md).

An `index` — the property operand of `.`, `?.`, and the `|.` step — is a
`string`, a `number`, or `['Number', exp]`, a computed index cast to a
number. Widening those positions to a bare `exp` was weighed and rejected:
`exp` and `index` overlap, since `['Number', e]` is both a `numberCast` and
an `op1`, so it would buy a second spelling of every computed key and no new
expressive power. A property named at run time is read by no binary id
but by a call of `['entry']`, the language's `entry` helper as a value,
which reads the enumerable own property a key names once converted, its
value or `undefined`, with `['hasEntry']` beside it answering whether
there is one, both
bypassing the prototype chain (including `__proto__`) and reading no
`length` of an array, a string or a function — the helper is the one
source spelling of the node (see the `entryJs` proof); calling a function
is not among the binary ids — a call's
receiver comes from the node holding it, which no `op2` id has anywhere to
put. A call's arguments — the last operand of `()`, the second of `?.()`,
the operand of every call step — are an item list, the list `[]` holds, read
by position: `f(a, b)` is `['()', f, [a, b]]`, and `f(a, ...b)` is
`['()', f, [a, ['...', b]]]`. The list is no node of its own, so it is never
shared or hoisted, and its position, not its first item, says it is a list:
`f('.', x)` is `['()', f, ['.', x]]`. A spread argument is a `...` item,
`f(...xs)` included: it is `['()', f, [['...', xs]]]`, and forwarding a rest
parameter, `(...r) => f(...r)`, is `['()', f, [['...', ['rest']]]]`. A spread
iterates its operand, so `f(...'ab')` passes `'a'` and `'b'`. Every callee
builds its own rest array from the arguments, so the caller's array is never
the callee's.

**An engine may form the arguments the way the callee reads them.** The
semantics are one array, the item list evaluated left to right with each
spread iterated, which the callee then reads: `['arg', K]` is its argument
`K`, `undefined` past the end of a short call, and `['rest']` the arguments
after the first `N`, the function's `length` and the entries of its
`option` together. `K` is not bounded by the `length`: a
parameter with a default is past it, as JavaScript counts it, and
is `['arg', K]` all the same, so reading it builds no array. No
node observes the one array — a function has no `['args']` of its own — so a
runtime that checks how many fixed parameters the callee takes at the call
may build the two arrays it reads instead: the fixed `[args; N]` and the
rest, whose element `K - N` an argument past the fixed ones then is.
The items are still evaluated in order, a spread still iterated, and the
boundary between the two arrays falls at the `N`th value, wherever a spread
puts it. A call to a function that reads no `['rest']` need not build one.
And where `N` is `1` an engine may pass the one fixed argument as the value
itself, no array around it: a curried function, `a => b => a + b`, then takes
each argument with no allocation at all, where the one-array reading would
allocate one per call.

## Chains

A JS member chain carries two kinds of hidden control flow that its operand
values do not: a property access hands its receiver to a following call as
`this` (`[42].at(0)` is `42`, but `const at = [42].at; at(0)` throws), and an
optional link skips the rest of its chain (`undefined?.a.b` is `undefined`,
but `(undefined?.a).b` throws). Parentheses move both boundaries, so both are
part of what a graph means.

The receiver is why `?.` cannot lower to a conditional. The naive desugaring
of `a?.at`, `a === null || a === undefined ? undefined : a.at`, answers the
very function `a.at` denotes, and a call of that answer has lost `a`: the
conditional made a value of it. So `(a?.b)(c)` keeps its receiver through a
`|!()` step inside the `?.` node instead. FunctionalScript reads no method as
a value, so no proof runs that desugaring on the host; the node-level half is
`failures.detachedReceiver` in [amnesia/proof.f.js](host/amnesia/proof.f.js), where
calling what `['.', a, 'at']` reads fails.

Neither is ever the result of an `exp`. Evaluating an `exp` produces an
ordinary value and nothing else, which is what keeps a node
context-independent and shareable by identity wherever it appears. So the
control flow has to be born, carried, and consumed inside one node — and the
node's **continuation** operand is where it is carried. A continuation is a
*lambda*: a function of the chain's current value whose argument is elided,
which is what the name says. It is not an `exp` and cannot be lifted out as a
shared node — `['|.', 'b']` means nothing on its own.

### Two bits, three lambda types

Those two kinds of control flow are two bits of state:

- **P** — a receiver is live
- **O** — a short-circuit region is open

Neither bit live is the definition of a node boundary, so there are three
continuation types and not four:

| | outside an option | inside an option |
|---|---|---|
| **receiver live** | `propertyLambda` | `optionPropertyLambda` |
| **value only** | *(an `exp`)* | `optionLambda` |

Each node hands its continuation the state it produces — `.` a property, `?.`
a property inside a region, `?.()` a value inside a region — and `()`
produces a bare value, which is why it alone has no continuation operand.

### Four steps

| step | effect | meaning |
|---|---|---|
| `['\|.', index, k]` | sets P, keeps O | property access; the input becomes the receiver |
| `['\|()', items[], k]` | clears P, keeps O | call the current value with the current receiver |
| `['\|?.()', items[], k]` | clears P, **sets** O | the same, `undefined` on a nullish current value — and the region it opens owns the rest of the chain |
| `['\|!()', items[]]` | clears P, **clears** O | the same as `\|()`, but *outside* the region: the parentheses ended it, so a short-circuit does not skip this step |

`?` adds a guard and `!` escapes one, which makes the three call steps a
complete taxonomy of how a call can relate to the region it sits in:

| step | relationship | example |
|---|---|---|
| `\|()` | inherits the region's guard | `a?.b(...c)` — skipped when `a` is nullish |
| `\|?.()` | adds its own | `a?.b?.(...c)` — also checks `b` |
| `\|!()` | escapes it | `(a?.b)(...c)` — happens regardless, receiver kept |

There is no fourth combination, and `!` pairs only with `()` because only
calls consume receivers — a close-then-access `|!.` would just be a `.` node
over the whole chain node, which nesting already spells.

### Which step is legal where

A step needs a production in a state exactly when moving it into a nested
node would be **observable**. Every alternative is justified by a live bit,
and which bit says why it cannot be a node instead:

| state | step | justified by | hands on |
|---|---|---|---|
| `propertyLambda` | `\|()` | P — nesting loses `this` | *(terminal)* |
| | `\|?.()` | P | O |
| `optionLambda` | `\|()` | O — the region must cover the call | O |
| | `\|.` | O | OP |
| `optionPropertyLambda` | `\|()` | O and P | O |
| | `\|.` | O alone | OP |
| | `\|?.()` | O and P | O |
| | `\|!()` | P — the region is closing anyway | *(terminal)* |

Leaving the continuation operand out is every state's third exit — the chain
simply ends and any live bit is dropped, which is also the correct spelling of
a bare `(a?.b)`, since closing a region with nothing after it is
unobservable. Ending is therefore an absence, not a value: `null` is a
primitive again, and it has no reading in a continuation position.

What is *absent* carries as much as what is present. `|!()` outside a region
is not a design decision — there is no bit to clear. The three real decisions
are `|.` in `propertyLambda` and `|?.()`/`|!()` in `optionLambda`: in each,
no live bit would be destroyed by moving the step into its own node, so the
production would be nothing but a second spelling. The sharpest case is `|.`,
which is in `optionPropertyLambda` and not in `propertyLambda` — same step,
same wasted receiver both times, and the difference is that O is live in one,
so the region will not let it leave. That single asymmetry is why `(a?.b).c`
throws where `a?.b.c` does not.

### Spellings

In this table `(...c)` stands for a call's whole argument list and `c` for
its item list: `f(a, b)` has `c = [a, b]`, and `f(...xs)` has
`c = [['...', xs]]` ([nodes](#nodes), above).

| JS | EDAG |
|---|---|
| `a.b` | `['.', a, 'b']` |
| `a.b.c` | `['.', ['.', a, 'b'], 'c']` |
| `a.b(...c)` | `['.', a, 'b', ['\|()', c]]` |
| `(0, a.b)(...c)` | `['()', ['.', a, 'b'], c]` |
| `a.b?.(...c)` | `['.', a, 'b', ['\|?.()', c]]` |
| `f(...c)` | `['()', f, c]` |
| `a?.b` | `['?.', a, 'b']` |
| `a?.b.c` | `['?.', a, 'b', ['\|.', 'c']]` |
| `(a?.b).c` | `['.', ['?.', a, 'b'], 'c']` |
| `a?.b(...c)` | `['?.', a, 'b', ['\|()', c]]` |
| `a?.b?.(...c)` | `['?.', a, 'b', ['\|?.()', c]]` |
| `(a?.b)(...c)` | `['?.', a, 'b', ['\|!()', c]]` |
| `(a?.b.c)(...d)` | `['?.', a, 'b', ['\|.', 'c', ['\|!()', d]]]` |
| `(a?.b).c(...d)` | `['.', ['?.', a, 'b'], 'c', ['\|()', d]]` |
| `a?.b(...c).d(...e)` | `['?.', a, 'b', ['\|()', c, ['\|.', 'd', ['\|()', e]]]]` |
| `a?.(...c)` | `['?.()', a, c]` |
| `a?.(...c).d` | `['?.()', a, c, ['\|.', 'd']]` |
| `(a?.(...c))(...d)` | `['()', ['?.()', a, c], d]` |

The `chains` section of [proof.f.js](proof.f.js) pins the shape of every
spelling above, `chainsJs` next to it runs them as JS on the host engine, and
[amnesia/proof.f.js](host/amnesia/proof.f.js) evaluates them as nodes.

### What cannot be written

The uniqueness is structural: the duplicate families a flat array of steps
admitted are not forbidden, they are unspellable, and the `unspellable`
section of [proof.f.js](proof.f.js) is one case per family.

| family | why |
|---|---|
| `a?.b?.c` | no lambda has a `?.` production; `?.` is only ever a node tag, so a guarded property access always starts a node |
| `a.b(...c)?.d` | `propertyLambda`'s `\|()` is terminal, so the chain exits |
| `(a?.(...b))(...c)` | `optionLambda` has no `\|!()`; the outer call is a plain `()` |
| `a?.b(...c)?.(...d)` | `optionLambda` has no guarded step either — the property variant `a?.b(...c)?.d` is family 1 |

The same holds for dead prefixes: `propertyLambda` has no `|.` production, so
plain property paths nest and `a.b.c` has exactly one spelling. "Exactly one"
is literal rather than "up to trailing junk", because every tuple in the
schema is closed — `['.', a, 'b', k, 'extra']` does not validate.

Two things the vocabulary makes disjoint deserve stating, because neither is
cosmetic. **The `|` prefix is a correctness requirement.** Unprefixed,
`['()', f, k]` would read as a well-formed `()` node — call `f` with `k` as
its arguments — and as a well-formed step — call the chain's value with `f` as
its arguments, then continue with `k`. Closedness bounds a tuple's length and
says nothing about its tag, so no arity separates those readings; only
disjoint vocabularies can, and the prefix does it without anyone having to
prove that a continuation could never also be an expression.
**Closedness by length is what a terminal rests on.** `propertyLambda`'s
`|()` and `optionPropertyLambda`'s `|!()` end the chain and have only the
two-element arity, so a continuation handed to one is a third element the
tuple does not declare, and the value is rejected rather than accepted with
the rest silently dropped — which is exactly what the length check gives and
what an `open` tuple would take away.

### Where the host engines disagree

One spelling is not checked in `chainsJs`, because the engines disagree about
it. When `u` is nullish, `(u?.b)(d)` must throw: the parentheses end the
chain, so `undefined` is called. V8 does throw; JavaScriptCore (hence
`bun test`) carries the short-circuit through the parentheses and evaluates to
`undefined` instead. That case is exactly the `|!()` step, so no JavaScript
oracle can establish it on every supported runner. The EDAG follows the
specification — `['?.', u, 'b', ['|!()', d]]` denotes the throwing
reading, and an executor must produce it whatever its host does — as
[amnesia](host/amnesia/module.f.js) does, where
`optionRegion.throw.closeStepOnUndefined` in
[amnesia/proof.f.js](host/amnesia/proof.f.js) evaluates the node and pins the
throw on every runner. `(u?.b).c`, the property counterpart, throws everywhere
and is what `chainsJs` pins for this boundary.

One pair of spellings has no proof **anywhere**, and it is worth being exact
about why. `a.b(...c)` and `(a?.b)(...c)` are both `TypeError` on a nullish
base and differ only in whether the arguments ran: the first throws at the
access with `c` untouched, the second short-circuits, evaluates `c`, and
throws at the call. `(a?.b.c)(...d)` against `(a?.b).c(...d)` is the same pair
one step further in. JavaScript cannot pin them, because they are `|!()`
terms; and neither can the node, because *both* readings throw, this language
has no mutation for a skipped operand to record itself with, and a `throw`
case is pass/fail rather than payload-inspecting (`fjs/AGENTS.md` §1.5). What
`amnesia/proof.f.js` pins is that each side throws where it should. The order
itself is carried by the shape of `callProperty` in
[amnesia/module.f.js](host/amnesia/module.f.js) — it takes the argument *node*
and evaluates it inside the call expression, so JavaScript's own order applies
— and by that function's JSDoc, which says so. Take an evaluated array there
instead and every test still passes.

Two further points about that disagreement, both worth knowing before reading
the commented cases in `chainsJs.throw`. It is the *engine*, not bun's
transpiler: `(u?.b)(d)` is equally wrong through `eval` and `new Function`
under bun, which hand the source straight to JavaScriptCore. And there is a
second, separate defect next to it — bun rejects `` (u?.b)`tag` `` at parse
with `SyntaxError: Cannot use tagged templates in an optional chain`, where
`eval` of the same text throws correctly, so that one *is* the transpiler.
It is [oven-sh/bun#31812](https://github.com/oven-sh/bun/issues/31812), filed
for the `new` sibling `new (baz()?.qux)()`; one root cause, the parenthesis
ceasing to end the chain, so restrictions that hold inside it leak past.
Both halves are tracked, with the versions they were measured on and what
unblocks them, in
[bun-optional-chain-parentheses.md](../../todo/blocked/bun-optional-chain-parentheses.md).

### The cost

A plain `a.b` is `['.', a, 'b']`, so a property access that ends its chain
costs nothing beyond the access itself — the continuation operand is present
only where a chain actually continues. The price is paid in the schema
instead: every kind that can end is written twice, once per arity, so the
shared prefix appears in both arms. There is no ambiguity, since
`propertyLambda` has no `|.` production and a property path keeps its unique
spelling.

The deeper cost is purity, and it is unchanged from any other shape that
spells chains out of steps. A continuation is structured now, but it is still
not an `exp`: the `a.b` inside `['.', a, 'b', ['|?.()', c]]` cannot be
shared, substituted, or hashed. That is the price of expressing control flow
that no value can carry, and it is confined to exactly the positions that
need it.

## Logical operators

Source `&&`, `||` and `??` are EDAG nodes of their own, `['&&', a, b]`,
`['||', a, b]` and `['??', a, b]`, the spelling the source and the
[operator spec](../../spec/operators/README.md) use. The right operand is a
lazy position, as a conditional's arms are: every pass that handles lazy
regions — evaluation, analysis, demand, sharing, placement and the
serializers — treats it as one, and the right operand of each is a tail
position, so `a || f(x)` with `f` the function itself is a loop transition.

A pass that needs the right operand as a region of its own, where the
operator has only an operand, uses the conditional each operator selects
with ([`logicalChoice`](../js/ast/module.f.js)). With the left value named
`t`:

| Source | Conditional |
| --- | --- |
| `a && b` | `t ? b : t` |
| `a \|\| b` | `t ? t : b` |
| `a ?? b` | `(t === null ? true : t === undefined) ? b : t` |

Sugar uses that form only where the right operand writes a source binding,
whose versions the conditional joins, or does not complete normally;
preparation, where the right operand transfers outward; memo planning,
where the right operand's demands change the loop's memo cells; the
tail-call conversion, where the right operand calls the function itself, so
`a || f(x)` is a loop; and the [IR lowering](../ir/from_fast/README.md),
which has no logical operator of its own. A conditional written in source,
such as `a ? a : b`, stays a conditional: no pass recognizes one as an
operator.

Between
[functionalscript/functionalscript#3145](https://github.com/functionalscript/functionalscript/pull/3145)
and the restoration, source logical operators were lowered to conditionals
and canonical EDAG refused the three tags. Graphs built in that period hold
only conditionals, which stay valid EDAG, so nothing is refused and no
adapter is needed. Content hashes of source that uses the operators change
back; a stored blob keeps its bytes.

## Caveats

- Neither `validate` nor `parse` is identity-aware, each in its own way:
  `validate` returns the original value — sharing intact — but re-walks a
  shared subgraph once per incoming edge (exponential in depth); `parse`
  rebuilds every container, so sharing is lost —
  [identity-aware-parse.md](../rtti/todo/identity-aware-parse.md).
  So `validate` is shape validation, not complete EDAG validation. No
  rule of an EDAG depends on which of its nodes are one object across a
  `=>` boundary: a node reached from two function scopes is a computation
  of each ([`analysis`](analysis/module.f.js)).
  In particular `parse` is not a way to canonicalize a graph: it constructs a
  fresh container at every position it visits, so two edges reaching the same
  input reference come back as two distinct outputs, flattening the one
  property the representation exists to carry.
- `[',', exps]` is shape-checked only. Its contract — at least two operands,
  the last the result, each earlier operand a true root: not reachable from
  another operand of the same `,` — is the emitter's to keep, as the `=>`
  scope rule is; a single-operand `,` is the identity, an operand a sibling
  reaches a redundant anchor, both non-canonical. `fjs/compiler/edag` keeps it:
  the operands before the result are the roots of what a module's export
  does not reach, in source order (the order among them is not yet
  canonical — the discussion's candidate is content-hash order).
- `['...', exp]` is shape-checked only, and what its operand must evaluate
  to differs by the container it sits in — neither constraint expressible in
  a shape-only schema. In an array the operand must be iterable (`[...1]`,
  `[...null]`, and `[...{a: 1}]` all throw); in an object anything goes,
  contributing the operand's own enumerable properties — of which a number,
  boolean, bigint, symbol, `null`, or `undefined` has none (`{...null}` is
  `{}`), while a string has its indices (`{...'ab'}` is `{0: 'a', 1: 'b'}`).
  Object spread reads those properties *through* getters, unlike the
  `entry` helper, which reads the descriptor's value and never calls one.
- `index` does not yet exclude `constructor`/`__proto__` —
  [excluded-string-values.md](../rtti/todo/excluded-string-values.md).

## Design

The semantics and operation vocabulary are decided subject by subject in
[edag-stage1-discussion.md](../../todo/edag-stage1-discussion.md). The module
boundary is the one stated at the top of this file: the compiler's temporary
`Unresolved { imports, edag }` wrapper, module resolution and serialization
stay in `fjs/compiler`, since import paths are not part of an EDAG. Generating the
Rust types and validation from this schema is
[rust-schema-codegen.md](./todo/rust-schema-codegen.md). The discussion
predates [Chains](#chains) above and describes the chain nodes as one call tag
carrying a flat `lambdas` array of steps; that array is gone, and this file is
the record for what replaced it and why.
