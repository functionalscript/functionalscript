# The runtime

The built-in functions, defined once. [`module.f.js`](./module.f.js)
holds two tables and exports `runtime`, six functions an executor can call. Two look up table entries, two implement
the `in` and `Boolean` operators, one makes a reference map, and one compares
values in structural order.
The `member` table holds the shared bodies for `startsWith`, `codePointAt`,
`map`, `concat`, `reduce` and `reduceRight`.
Each is a FunctionalScript function of the receiver alone, answering `undefined`
for a receiver the name is no member of, or the function of the arguments
as the call passed them, `undefined` past the end — the body dispatches on
its receiver's type itself, and an executor asks it in two steps, the
first before any argument exists. The `statics` table holds the static
functions by id, the path [`../static`](../static/module.f.js) admits
joined by `.` as the EDAG spells the node — `Object.is` — each a function
of the arguments alone. A module calls the built-in, `Object.is` or
`Number.isInteger`, and every executor resolves that name through this
table. A body shared with an ordinary library is imported from its one
implementation, as the URI-component encoder is. An id every executor binds natively,
`Object.entries`, holds the built-in itself, so every admitted id has a
value and the table is complete. `runtime.static` answers the entry of
`statics` for an id, or `undefined`; `runtime.dot` answers the callee of a
member call, below; `runtime.in` is the body of `"k" in o`, the
enumerable own entry of an object, an array or a function, or the
`length` an array and a function own, and a throw on a primitive, which
an executor answers the operator's node by, or
substitutes natively — the key rule that keeps its answer JavaScript's
is the parser's ([`2346-in-operator.md`](../../../spec/todo/2346-in-operator.md)). The tables are exported too, for the type pins, the
proof and the Rust printer; no executor reads them. The proof checks every
static body's exact semantic cases against the host's own built-in at the
same path; `Math.log2` also has numerical reference cases with an error
tolerance. The design
of the statics is [`../todo/runtime-static.md`](../todo/runtime-static.md).
A member name without a body is absent, and each VM answers it from its own
native table. The proposal and the steps still to take are
[`../todo/runtime.md`](../todo/runtime.md).

`runtime.structEq(a, b)` compares arrays by index and records in own entry order.
The Rust backend captures this FJS function when it creates a `['structEq']`
helper. The common runtime supplies its SameValue function and native entry
enumerator when building the comparator.

`runtime.Boolean` is `value => !!value`. Every `Boolean` conversion evaluates
its operand and invokes this body, including the zero-argument spelling whose
operand is `undefined`. Logical negation supplies truthiness without calling
`valueOf` or `toString`; objects and functions are true, including empty
containers. The body calls no runtime operation, so it can run during runtime
initialization. Each executor uses this body, and a missing binding is refused
as `no binding for the Boolean operator`.

`Object.keys` and `Object.values` project keys and values from native
`Object.entries` through the same typed array `map` helper that implements
the member function. The runtime captures the entries function once and calls
both functions directly. Enumeration order and undefined-valued entries come
from the existing primitive. Values retain their reference
identity, and each call creates a fresh result array. These projections also
use the native array mapper in generated Rust.

`concat` dispatches to the typed array and string bodies in
[`../members`](../members/module.f.js). An array call copies its receiver,
spreads array arguments one level and appends every other argument whole;
the result is fresh and retains element identities. A string call appends
each argument's explicit `String` conversion in order. Both accept any
number of arguments, preserving the difference between no argument and an
explicit `undefined`. The bodies use primitive operations and plain helper
calls, so they can run while the runtime is being initialized. Both
executors require these shared bodies; their former native implementations
are removed. Own properties still shadow the built-in through `runtime.dot`.

Array `reduce` visits elements from the start, and `reduceRight` visits them
from the end. Each passes the accumulator, element, index and original array
to the callback. An explicit initial value, including `undefined`, starts the
accumulator. When omitted, the first element in the traversal supplies it and
the callback starts with the next element. Both methods validate the callback
even on an empty array. An empty array returns a supplied initial value and
throws if it has none. A callback that throws ends the reduction immediately.
The EDAG interpreter and other language targets use the
[FunctionalScript reductions](../members/array/reduce/module.f.js).
Generated Rust calls NaNVM's left-to-right or right-to-left fold.

## `tryFold`

`runtime.tryFold(step, complete, source, initial)` traverses an array or expands
a string into code points. A step returns `[false, nextState]` to advance or
`[true, result]` to finish immediately. Exhaustion calls `complete(state)` once.

## Inside the admitted set

Which names a module may call stays
[`../prototype`](../prototype/module.f.js)'s: the prototype name lists and
`prohibitedCalls` for the parser, `allowedCalls` for every executor.
[`types.ts`](./types.ts) pins every key of `member` to that set, and
every entry to a body of the receiver alone, so a body for a name the
language does not admit fails `tsc`, and [`proof.f.js`](./proof.f.js)
checks the same at run time. Which types a name is a member of is the
body's own first step, `typeof self === 'string'`, not a key of the
table: one function per name, for every receiver. The keys are not the
admitted set and need not be: a table keying every admitted name with a
marker in place of a body would only duplicate the parser's list.

## URI component encoding

`encodeURIComponent` has one FJS body in
[`text/percent/encode_uri_component`](../../text/percent/encode_uri_component/module.f.js),
shared with the percent library. The global converts its first argument once
with `String`, leaves ASCII letters, digits and `-_.!~*'()` unchanged, and
writes every other UTF-8 byte as an uppercase percent escape. UTF-16 surrogate
pairs form one scalar; an unpaired surrogate fails, including a high surrogate
at the end of a string. FJS observes the failure rather than JavaScript's
catchable `URIError` object.

The library exports this body as `encodeUriComponent`; its former
`encodeURIComponent` binding is renamed because the admitted global reserves
that identifier.

The body reads UTF-16 through the existing `charCodeAt` intrinsic and uses
primitive string indexing and integer arithmetic. It calls no member function
or runtime-defined static, so loading the runtime requires no encoder binding.
Represented execution and generated Rust, including Rust compiled to WASM, run
this same body; no native URI encoder or dependency is added. The
[admission record](../../../spec/todo/2360-built-in.md#encodeuricomponent-proposal-and-approval)
records this common-runtime choice.

## Math functions

`Math.fround` has one FJS body here, shared by represented execution and
generated Rust, including Rust compiled to WASM. It converts its first
argument once with `ToNumber`, finds the binary32 spacing using an exact
bounded exponent search, then rounds to the nearest multiple with ties to
an even significand. Subnormals use a fixed spacing of `2 ** -149`.
Applying the sign last preserves negative underflow zero; overflow produces
the corresponding infinity. NaN, infinities and both zeros remain unchanged.
The result is an ordinary FJS number with binary32 precision.

There is no native fround binding or cast in the executors. This shared body
is an explicit exception to the general native Math policy below, approved
in the [admission record](../../../spec/todo/2360-built-in.md#mathfround-proposal-and-approval).
Any later native pattern substitution must preserve the same semantics.

`Math.max` and `Math.min` use Rust's `f64::max` and `f64::min` and core WASM's
`f64.max` and `f64.min` after converting every argument in order with
`ToNumber`. The executor handles the JavaScript boundary cases around those
native comparisons: no arguments return negative infinity for `max` and
positive infinity for `min`; any `NaN` makes the result `NaN`; positive zero
wins for `max` and negative zero for `min`. Conversion continues after `NaN`
or either infinity, so a later conversion failure still throws. Their runtime
entries are the JavaScript built-ins, and WASM needs no third-party dependency.

`Math.sqrt` and `Math.ceil` are native: Rust provides `f64::sqrt` and
`f64::ceil`, and core WASM provides `f64.sqrt` and `f64.ceil`. Square root
preserves negative zero and returns `NaN` for negative nonzero inputs.
Ceiling rounds toward positive infinity, preserving negative zero for inputs
between `-1` and zero. Both convert once with `ToNumber` before the numeric
operation and preserve `NaN`, signed zero and positive infinity.

`Math.imul` is native through Rust's `i32::wrapping_mul` and core WASM's
`i32.mul`. Each argument is converted in order with `ToNumber`, then to a
32-bit integer; the low 32 bits of the product are returned as a signed
integer. Missing, nonfinite and zero arguments convert to zero. All three
runtime entries hold the JavaScript built-in itself, reject bigint inputs
including bigint results from conversion, and need no third-party WASM
dependency.

`Math.abs` is native: Rust provides `f64::abs` and core WASM provides
`f64.abs`. It returns positive magnitudes, including positive zero for `-0`
and positive infinity for negative infinity, while preserving `NaN`. The
runtime table holds the JavaScript built-in itself; represented execution
and Rust convert once with `ToNumber` before the numeric operation. No
dependency is added. See the
[admission record](../../../spec/todo/2360-built-in.md#mathabs-proposal-and-approval).

`Math.floor` is native: Rust provides `f64::floor` and core WASM provides
`f64.floor`, rounding toward negative infinity. Both zeros, infinities and
`NaN` are preserved; negative fractions, including negative subnormals, round
to the next lower integer. As for `Math.trunc`, the runtime table holds the
JavaScript built-in, and represented execution and Rust convert once with
`ToNumber` before the numeric operation. No dependency is added. See the
[admission record](../../../spec/todo/2360-built-in.md#mathfloor-proposal-and-approval).

`Math.trunc` is native: Rust supplies `f64::trunc` and core WASM supplies
`f64.trunc`, both rounding toward zero while preserving signed zero and
infinities. The runtime table holds the JavaScript built-in itself. Represented
execution and Rust apply their existing `ToNumber` conversion before the native
numeric operation, retaining bigint rejection and conversion failures. WASM
needs no third-party dependency. See the
[admission record](../../../spec/todo/2360-built-in.md#mathtrunc-proposal-and-approval)
for the native references and boundary cases.

`Math.log2` has one numerical body here. The represented executor runs it
and the Rust backend compiles it; Rust does not substitute `f64::log2`.
The body converts its argument with `ToNumber` and handles JavaScript's
exact special cases. Its numerical kernel follows the FreeBSD/fdlibm
polynomial and compensated combination from
[OpenLibm](https://github.com/JuliaMath/openlibm/blob/master/src/e_log2.c).
A table of exact powers of two reduces the input to the interval around
1; a Dekker arithmetic split replaces the source's IEEE word operations.
It needs no other `Math` function and no third-party runtime dependency.

The proof checks a two-ULP error target against literal references computed
with mpmath at 100 decimal digits from the exact binary64 inputs. The cases
include neighbours of 1 and of the reduction boundary, subnormals and
extreme magnitudes. A separate proof checks every representable power of
two, from `2 ** -1074` through `2 ** 1023`, exactly. This validates the
listed cases; it is not a proof of a global two-ULP bound. Ordinary positive
answers are implementation-approximated under ECMAScript, rather than
required to match each host engine bit for bit.

To reproduce a reference row `[input, expected, ulp]`, decode the input as
a binary64 value first, then pass its exact integer ratio to mpmath:

```python
import math
import mpmath as mp

mp.mp.dps = 100
x = float.fromhex('0x1.8p+0')  # exact binary64 input, here 1.5
numerator, denominator = x.as_integer_ratio()
expected = float(mp.log(mp.mpf(numerator) / denominator, 2))
ulp = math.ulp(expected)
print(x, expected, ulp)
```

The binary64-rounded reference output determines the ULP, not the input's
magnitude; using an input-relative tolerance would hide large errors near
1. Mpmath is a development tool for generating these literals and is not
an FJS, Rust or WASM dependency.

For further `Math` admissions, use native functions only when compatible
operations exist in both Rust and core WASM. If either lacks one, write
its body in the common runtime and use it in Rust too. WASM has no logarithm
instruction, so both `Math.log2` and a possible supporting `Math.log` need
shared bodies. Native substitutions can follow later; WASM adds no
third-party dependencies. This is the rule approved in the
[Math.log2 admission record](../../../spec/todo/2360-built-in.md#mathlog2-proposal-and-approval).
The separately approved `Math.fround` admission keeps its common body even
though both targets have native narrowing conversions.

## The names without a body

The VMs bind these natively:

- the **primitives**, which no body can define in terms of the rest — for
  a string, the code-unit read `charCodeAt` and the substring `slice`;
  among the static functions, `String.fromCharCode`, for constructing UTF-16
  strings from code units, and `Object.entries`, since enumerating keys is
  what no body can do otherwise, which [`../static`](../static/module.f.js)
  lists as `natives`; `length` is a property each value owns and is on no
  list, and an array element is read by a runtime number index, which the
  language has. A member primitive a body needs is an **intrinsic**
  ([`../intrinsic`](../intrinsic/module.f.js)): a function the body calls,
  `slice(self, start, end)` in `found` and `charCodeAt(self, at)` in
  `codePointAt`, whose own body is the one member call and which the
  compiler recognizes whole as a node every executor answers natively, so
  no body of this module makes a member call;
- the **compatible native math operations** available in both Rust and core
  WASM, currently `Math.trunc`, `Math.floor`, `Math.abs`, `Math.sqrt`,
  `Math.ceil`, `Math.imul`, `Math.max`, `Math.min` and `Math.clz32`, under the target
  rule above; `Math.round` has no such operation — Rust rounds a tie away from zero and
  core WASM to even — so it is a body here, over the native floor;
- the names whose body **waits on further implementation** — `toLowerCase` and `toUpperCase` on a string from a code
  unit, now admitted as the native `String.fromCharCode`, over which the Unicode case tables are
  written; the number formatters and a nondecimal `toString` radix on
  `BigInt`, over which the exact decimal expansion of a double is written.
  The casing bodies can now use the admitted native static.

Every other name is absent only until its body is written; the rest of
the string and array names are the next batches.

## How each VM binds it

A VM answers a call on a receiver in the order the runtime's `dot`
writes once: the receiver's own property, its presence asked by `hasEntry`
so that an own `undefined` is found and its value read by `entry`; else
the **runtime's body**, asked for the receiver alone — the function of
the arguments, which the VM then calls, or `undefined`; else the
`TypeError` for calling `undefined`, with nothing built on the way. A
**native** implementation stands in for a body a name does not have yet,
asked where `dot` answers `undefined`: every VM asks `dot` first and its
natives after, so a body answers its name wherever it is called, and the
native table holds the names without one, which
[`../todo/runtime-members.md`](../todo/runtime-members.md) gives their
bodies one at a time. The guard
of an optional call, `a.startsWith?.(x)`, asks the
same steps before it evaluates `x`, the body's first step among them; a
body is pure, so a guard and a call ask it twice at no cost but the
call.
A native table entry beside a body is unreachable through ordinary calls,
since `dot` answers first. For the three array helpers, Rust substitutes
their implementations when generating the runtime. The corpus in
[`../../nanvm/member`](../../nanvm/member/module.f.js) checks every body
against the host engine, which stays the oracle for a name without one,
as it was for every name before. The completeness table
[`../../nanvm/methods`](../../nanvm/methods/module.f.js) generates counts
a body as an answer: every admitted pair is answered, natively or by a
body, and no other pair is.

- **The represented interpreter** —
  [`edag/host/method`](../../edag/host/method/module.f.js) — implements
  most names natively through the host's own built-ins, and the rest from
  the runtime its executor is given: the evaluated `runtime` export, in the
  `runtime` field of an `amnesia` or `memo` context
  ([`edag/host/operations/types.ts`](../../edag/host/operations/types.ts)), which
  reaches every function the invocation calls. The transpiler takes it as
  `interpret(load)`, a `RuntimeLoad` run once the root is known to be a
  module. The CLI and compiler demo use the `runtime` export of the
  embedded EDAG. The native compiler can therefore compile a module with
  only its source and imports present. The NaNVM harness loads the runtime
  from the repository source for the fixture expectations it writes. An
  executor given no runtime answers a body's name with the `TypeError` of a
  VM that binds nothing, never with a host built-in.
- **NaNVM** — `npm run gen` compiles this module to
  `nanvm/lib/tests/test/gen.runtime.rs` through the compiler's runtime
  printer, the compiler being the generator: the `runtime` export as a
  value, `runtime::<A>()`, printed by the ordinary backend as any module
  is, which a compiled module that uses a built-in carries, pruned to
  what it uses, and through which it reads a static and a
  call step asks the body of a name ("How NaNVM finds it" below). No VM
  holds a runtime. The native tables in `vm/lambda` keep every name
  without a body.

The generator also writes the module's EDAG as
`gen.edag.js` beside it, an ordinary JavaScript module exporting the graph
as `unknown`. This explicit data boundary prevents TypeScript from
expanding the shared graph into an oversized inferred API.
The CLI, demos and corpus proofs evaluate this graph to obtain the runtime.
The [generation entry point](../../dev/gen/main.mjs) runs independently of
the CLI so it can recreate the graph after `npm run gen:clean`.

## How it is compiled and used

One source, three forms, and each executor runs the one it can:

```mermaid
flowchart LR
    src["fjs/js/runtime/module.f.js<br/>the source"]
    compiler["runtime generator<br/>link the authored source"]
    host["host function<br/>import"]
    edag["gen.edag.js<br/>EDAG"]
    rust["nanvm/lib/tests/test/gen.runtime.rs<br/>Rust"]
    proof["runtime proof<br/>the body on host values"]
    corpus["CLI, demos and proofs<br/>evaluate once, pass as the context's runtime"]
    harness["harness<br/>interpret(pureOk(runtime)), compiled live"]
    interpreter["EDAG interpreter<br/>amnesia and memo"]
    naive["nanvm-lib<br/>runtime::#lt;A#gt;(), the value a compiled module takes"]
    step["a call step<br/>own property, body, native, TypeError"]
    src -->|import| host --> proof
    src --> compiler
    compiler -->|npm run gen| edag --> corpus --> interpreter
    src -->|interpret| harness --> interpreter
    compiler -->|npm run gen| rust --> naive
    interpreter --> step
    naive --> step
```

The host function is what `import` gives and runs on host values only;
the runtime's own proof uses it and nothing else does. The EDAG is what
the interpreter uses: a consumer evaluates it once to the module's export
object and passes that in the executor's context, or, where it already
has the compiler loaded, interprets the source on the spot, as the
harness does. The Rust is what NaNVM binds. Whatever the form, a call
step resolves the same way: the receiver's own property, the runtime's body, the VM's
native implementation for a name without one, the `TypeError`.

## How NaNVM finds it

A compiled module carries its runtime. Its function,
`pub fn module<A: IVm>() -> Result<Any<A>, Any<A>>`,
builds the runtime value first, under the local name `runtime`: this
module's `runtime` export printed by the ordinary backend as any module
is, pruned to what the compiled module uses — the operators it spells,
`static` over the ids it reads, `dot` over the member bodies of the names
it calls — so the two are one program and declare each literal once. A
module that uses no built-in builds none. `fjs compile` bundles the
runtime it ships with, and each generator the one it links from this
source.

A module takes no runtime parameter: compiled with no runtime graph, one
that reads a built-in is refused. `runtime::<A>()` in `nanvm-lib` is the
whole runtime as a value. The module
reaches every built-in through the value it carries. For `[1].map(() => 5)`, the output is
`Any::dot(c0, String::from_static(&LITERAL_0).to_any()).end_call(&runtime, c1)`,
over the static that holds `"map"`, and the library
takes it from there:

```mermaid
sequenceDiagram
    participant M as compiled module
    participant L as nanvm-lib call step
    participant R as the runtime value
    M->>L: Any::dot([1], "map").end_call(&runtime, args)
    L->>L: own property? none on an array
    L->>R: runtime.dot(receiver, "map")
    R-->>L: the common member wrapper bound to the array
    L->>L: f.call(args)
    L-->>M: the answer, or Err(thrown)
```

`Member::call` in `vm/lambda/member.rs` resolves in that order — the
receiver's own property, the runtime value's `dot`, asked for the
receiver and the key and answering the function of the arguments or
`undefined`, the native table in `vm/lambda/method.rs` for a name without
a body, the `TypeError` for calling `undefined` — and the `?.()` guard
asks the same lookups, before any argument is evaluated. A call step on a
member takes `&runtime` for that; a step on a plain value, and a property
read, take none. The native table shrinks as the names it answers get
bodies ([`../todo/runtime-members.md`](../todo/runtime-members.md)), down
to the intrinsics' names, `slice` and `charCodeAt`, which no body
defines; its step stays while the table holds a name.

**A static function is a value with no receiver.** The EDAG spells
`Object.is` as the value `['Object.is']`, and `Number.isInteger` as
`['Number.isInteger']`, and the Rust backend prints the read as
`static_read(&runtime, "Object.is")?`, the value's `static` function
called with the id: the one closure the runtime holds for it, so every
read is the same function and `===` compares identities, as JavaScript's does,
which `nanvm/harness/fixtures/object-is.mjs` checks on NaNVM against the
interpreter, and `number-predicates.mjs` for the `Number` predicates over
every kind of value. A path the value holds no function at is refused,
never answered with `undefined`: the parser admits a static only from
[`../static`](../static/module.f.js), and the represented interpreter,
asking its context's runtime's `static` the same way, fails naming the id
where a runtime answers no body. `Object.entries` has no body: the
`statics` table lists it as the built-in itself, the represented interpreter
answers it with a function value of its own, `edag/host/property`, and in
NaNVM's value it is a closure over `Any::entries`
(`nanvm/harness/fixtures/object-entries.mjs`). The completeness test in
`vm/lambda/method.rs` checks every path `../static` admits is a function
of the value.

**Where the runtime rides.** A closure captures nothing from the Rust
scope around it, so a function body that reaches a built-in — a member
call, a static read, in it or in a function it makes — holds the runtime
in its frame, one slot after its own, and reads it as `A::frame(self_)[k]`
as it reads any slot; a module whose scope reaches none builds no
runtime. Every module has the one signature, with no parameter.

**The runtime module itself is printed with no runtime in scope.** The
runtime printer, [`fjs/compiler/rust/runtime`](../../compiler/rust/runtime/module.f.js),
hands this module's `runtime` export to the same backend, into
`pub fn runtime<A: IStaticFunction>() -> Result<Any<A>, Any<A>>`.
Every static body the `statics` table names carries the
NativeFunction text of its id, `function is() { [native code] }`, in
place of its body's, since a static function is the built-in, not its
body, and `String(Object.is)` is observable — the represented interpreter
spells the same text from the static node, `staticText` in `fjs/edag`,
and `object-is.mjs` holds the two to one text; a member body, a helper
such as `found`, and `dot` and `static` themselves keep their bodies'
texts, since no program reads any of them as a value. And a member
call or a read of a static function this module defines, anywhere in it,
is refused by name, since the scope has no runtime to dispatch through:
the core may not use what it defines. A body reaches a native through an
intrinsic, `slice`, whose call step asks no runtime, `end_call_native`,
and another body by reading it as a value. `nanvm-lib` ships no compiled
runtime: `gen.runtime.rs` is the whole one, under the crate's `tests/`,
read through a `#[path]` under `#[cfg(test)]` by the crate's own tests,
which is why it says `use nanvm_lib::…` and the crate declares
`extern crate self as nanvm_lib` for them. A file of the operator corpus
carries its own runtime, pruned, as a compiled module does.

The same generator writes `nanvm/fjsrs/tests/generated/gen.runtime.native.rs`
for the tests of `fjsrs`. Its `runtime()` uses the application’s concrete VM alias. Eligible
module-level functions use static descriptors. A body that captures another
static function loads that function by its descriptor. A member factory
creates a closure with a frame for each receiver when called.

When generating either Rust runtime, the printer recognizes the private
FunctionalScript helpers for array `map`, `reduce` and `reduceRight` by
function identity and emits their NaNVM implementations. The shared member
wrappers check the receiver, bind it and supply the observable function text.
A compiled module resolves the call through the runtime its host provides.
See [the design rule for substitution](../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution).

## Two invariants

The shape is a bootstrap — the compiler writes the runtime, and a
compiled compiler runs under it — and two invariants keep it from being a
cycle:

- **Compiling needs no runtime; only running does.** Parsing and lowering
  run no body. The host engine runs the compiler as JavaScript, its own
  built-ins answering the compiler's `.map` and `.slice`, so `npm run gen`
  can delete every generated file and still write the runtime's EDAG and
  Rust from source. A runtime is needed to *run*: an executor evaluating a
  module whose initialization calls a body's name, or the compiler itself
  once compiled and run on a VM, where the runtime the previous compiler
  wrote is the fixed point. An optimizing pass that evaluated at compile
  time would be the one place the compiler runs bodies; it takes the
  runtime as an input, as the executors do, and folds nothing a body
  answers when given none, so the runtime is always compiled with no
  runtime, whatever the pass does elsewhere.
- **Nothing in the runtime calls a member function or reads a static
  function defined by the runtime: no initializer, and no body.** The module builds closures and
  nothing else, and so does every module it imports, transitively — a
  helper shared with the rest of `fjs/` must hold this too, or be inlined —
  so the runtime can be interpreted from nothing. Loading it from source
  relies on exactly that: `runtimeAt` interprets it under `noRuntime`, so a
  member call or a static read in any initializer of the closure fails the
  load rather than passing unnoticed. A body reaches a native through an
  intrinsic, `slice` in `found` or `charCodeAt` in `codePointAt`, called
  as a function ([`../intrinsic`](../intrinsic/module.f.js)), and another
  body by
  reading it as a value, never by its name: the core may not use what it
  defines, and the whole module is the core, which the proof checks on the
  compiled EDAG — no chain step anywhere in it, and no static node but the
  natives the table lists as themselves. `Object.entries` is captured once,
  shared with its table entry and called by the keys and values bodies; every executor
  binds it without a runtime. This is what lets NaNVM hold the
  runtime as a value its bodies never name: the runtime printer prints the
  module with no runtime in scope, so a member call or a static read of a
  body anywhere in it, body or initializer, is the backend's refusal, by
  name, and a native static is the built-in itself ("How NaNVM finds it").

## Giving a name its body

1. Write the body here — a function of the receiver, `undefined` for a
   receiver the name is no member of and the function of the arguments
   otherwise — with its proof case by case, and `npm start compile`
   accepting the module.
2. Remove the interpreter's native case in `edag/host/method`, so the
   body is what answers it there.
3. Remove NaNVM's entry in `vm/lambda` and the typed method under it:
   `dot` is asked first, so the entry is unreachable once the body exists,
   and the completeness test counts the body as the answer.
4. `npm run gen`, then the corpus: the name's cases in `nanvm/member` run
   the body through `amnesia` and on NaNVM.

`startsWith` is the first; `codePointAt`, over the intrinsic `charCodeAt`,
the second. Array `map` checks the callback before iterating, passes the
element, index and original array, and propagates the first throw. Its
[FunctionalScript body](../members/array/map/module.f.js) stacks array chunks
and merges equal-sized neighbors, preserving input order with O(n log n)
element copies. The Rust helper reserves space for the receiver's length and
writes each callback result into the output buffer in order.
