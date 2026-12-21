# Prepared FAST to Rust

This module spells the [prepared FAST model](../../js/ast/prepare/README.md)
against the `nanvm-lib` API. Common conversion and preparation have already
selected shared bindings, evaluation regions, memo lifetimes, loop storage and
transfers. The serializer chooses Rust names, grouping, declarations, runtime
operation calls and token marks.

`scope(block, options, external)` returns Rust lines and import-use metadata in
a `Result`. `scopeTagged` uses the same emitter with token kinds attached to
keywords and literals. File output uses `plainPrinter` and display output uses
`taggedPrinter`. Each supplies token spelling for the body and its enclosing
Rust item. `valueTagged` renders one value. The serializer reports compilation
errors in its `Result`. Generated Rust expressions and lazy callables produce
`Any` directly. VM failures panic, and a source throw invokes `Any::throw`
with the thrown value. Parentheses preserve the grouping of nested operators
and ensure a borrow or method call applies to the entire operand.

A prepared memo stores its first successful value and leaves a failed initialization uncached.
Its demand callable uses a borrowed `dyn Fn` reference, keeping memo dependency
diamonds out of nested anonymous closure types while retaining lexical capture
lifetimes and stack allocation.

Array and call spreads emit `spread_item(operand)` at each item's position.
This establishes the iterator before any later operand can run, so a reached
invalid spread fails before a later throw or divergent call. Receiver lookup
still precedes arguments, and optional calls keep their argument list in the
selected callable. Only immutable arrays and strings are iterable; their
iteration cannot throw or run represented code. `spread_array` can therefore
consume established iterators after evaluating the items while retaining its
length and allocation checks. This does not change allocation-failure timing.

Computed object keys emit `property_item((key).to_string(), value)`. Rust
finishes the first argument before evaluating the second, so each key is
evaluated and converted once before its value starts. A failed conversion
panics immediately. Grouping preserves block and conditional receivers.
Static string keys retain their typed literal spelling.

`bindingTagged` spells a declaration under a caller-supplied name through the
same declaration path as ordinary prepared bindings. The corpus supplies its
named values through [common graph conversion](../../edag/to_fast/README.md),
including values reached once. The [EDAG adapter](../../edag/rust/module.f.js)
preserves their identities and dependencies. `External` entries associate
already established binding identities with Rust expressions and optional
import uses; the target does not rediscover those bindings.

A scope declares each distinct string and bigint literal once, as a
`LITERAL_n` static, and loads it wherever the literal is a value, a property
key or a runtime lookup key. The concrete `String::from_static` and `BigInt::from_static`
constructors load those constants as values.

A property chain in a scope receives an `Index`. A string key uses the
constant directly as `Index::String(&LITERAL_n)`. A precomputed integer
key in the `u32` range uses `Index::Element`, including both numeric zeros.
Other precomputed numbers use their JavaScript property names, so
`Number(-7.8)` and the string `"-7.8"` share a constant. The string
`"-0"` remains distinct from the numeric key `-0`, and a numeric value
outside a key retains its sign bit. For a dynamic key, the chain evaluates
`Number(value)` once in the step that needs the key. An optional step that skips the key
also skips its conversion. A value or a binding printed alone has nowhere
to declare a static and uses the `Any` property API with literals built
by `vm::unstable` calls.

The statics come back apart from the scope's lines, for the caller to place,
with every literal in reach of the scope. A later scope of the same function
is given those as `known`: it reads them by their statics, declares only its
own, numbered after them, and answers the whole set again. Two scopes of one
function then hold one static per value.

A literal's constant is made by `ascii`, `utf16` or `bigint` of
`nanvm_lib::vm`, which are `unsafe`: two constants of one value compare as
different values, and only a program that declares each literal once can
promise there is no second. `useLines` answers, after the imports, a safe `const
fn` of the same name for each one the file uses, so the promise is written
once per generated file and its declarations read as before; `imports` is
the same for a file of several scopes, with exactly the names given. Hand-written
code has no such wrapper and builds its strings and bigints as copies.

A binding's number and a loop target's object identity determine names.
Indices provide readable stems, with distinct suffixes when different targets
have equal indices. Parameters use their argument positions. In a scope a
module-level function whose captures are all static and whose body needs no
runtime can have a `StaticFunction` descriptor. Its body reads captured
constants directly and loads its own descriptor for a self-reference.
Functions created at run time read their captures by frame position.
Repeated reads of one immutable binding share a slot. Each binding in the
body still reads its original value, including when a later slot changes
position. A closure carries the runtime only if it or a nested closure
needs it. Members of a recursive group share the same frame.

When a plain export object builds its properties in order, the serializer
can move a local into its last capture inside a property initializer. It
keeps the owner if another property reads it later.
`Options.runtime` supplies the runtime expression for operations that need
it, and `Options.text` supplies each prepared function's represented source
text.

A scope of more than 64 statements is cut into parts. Every local of a scope
lives to the end of it, so as one Rust function the scope grows with the
program, and the Rust compiler's time for a function grows faster than the
function. A part is a closure that the unstable helper `module_part` runs as
a function of its own:

```rust
static ARRAY_18: StaticArray<2> = …;
let (_b17, _b18,) = module_part(|| {
    let _b16: Any = …;
    let _b17: Any = [_b16].to_array().to_any();
    let _b18: Any = Array::from_static(&ARRAY_18).to_any();
    (_b17, _b18,)
});
```

It declares at most 64 locals, spelled as they are in a scope of one
function, and captures what it reads of earlier parts. It returns its locals
to the scope, except one that a statement of the part takes, which nothing
after it reads. Only a `define` goes into a part. A function group, a slot,
a memo or a control statement stays in the scope and ends the part before
it, and so does the static of a named descriptor: it is an item, in scope
for every part wherever it is written. The scope runs once, so a part costs
the program nothing; measurements are with
[`module_part`](../../../nanvm/lib/src/vm/unstable/README.md).

`Options.links` names the static built-ins the module links. A direct one is
called where it is read. Any other is a local of the module: a function that
reads one carries it in its frame, after its captures and any runtime slot, and so
does every function around that one, which passes it down. Such a function
has no `StaticFunction` descriptor. The serializer finds these functions in
the prepared instructions it writes, as it finds every other name, and not in
the graph they came from: a body that preparation wrote into another function
([a function used once](../../js/ast/prepare/inline/README.md)) brings its
built-ins to the function it is written in.

A call takes a view of its callee and of each argument. Member access
through `.` or `?.` takes a view of its receiver. The `in` operator is a
method of the value's view, `v.in_(&key)`, with a string key, so the check
needs no runtime capture.
A slot of the function's frame or of its arguments is
seen where it lives, `_frame.view(k)` and `Any::view_argument(_args, k)`:
nothing writes one while the function runs. The runtime is seen the same way
by an operation that consults it. An immutable local is seen in place,
`_b0.view()`, even before a computed argument or key. A mutable slot
that owns its value needs a snapshot if a later operand can write it.
A member chain holds its receiver until the chain ends, so the key
and the remaining steps both matter. A slot the function
keeps, in a container, a frame or its result, is read as a value:
`_frame.item(k)` and `Any::argument(_args, k)`.

A value is seen where it lives when it is a slot of the function's frame or
of its arguments, a constant, an immutable local, or a property of one of
these read by itself. A local defined as such a value is a `ViewAny<'_>` and
no `Any` of its own: `let _b1: ViewAny<'_> = Any::view_argument(_args,
0).dot(Index::Element(0));`. Values are immutable, so what a container holds
lives as long as the container, and the view counts no reference. It is
copied where the value is kept, `_b1.to_any()`, and passed as it is where it
is looked at, `_b1`: a view is `Copy`. A call, a computed value and a property
read with a step after it make a value of their own.

A loop variable is a view where every value written to it is one that
outlives the loop: a slot, a constant, a local declared no deeper than the
variable, or a property of the variable itself. `while (at !== null) { …; at
= at[2] }` then counts nothing per round. A value one round declares ends
with the round, and a variable written from one keeps its own copies; so does
a variable that is a view of such a variable. A `define` that takes the only
read of a local stays a move, which is cheaper than a view and a copy. A
module's own locals stay owned, because the module moves each one at its last
use.

A group created at run time shares one capture frame across its members.
The serializer emits one `Function::function_group` call. Each body uses `Function::group_member`
to reach a sibling, including siblings returned as values. When a scope's
captures and every member resolve at compile time, it emits a
`StaticFunction` descriptor per member. Those bodies name the descriptors
and their captured constants directly. A value printed outside a scope has
nowhere to declare one and uses the group constructor for both cases.

A terminal loop exit uses the same labelled `loop { ... }` spelling as a loop
statement. It is the block's final expression, with no normal result or
synthetic fallback. Returns and throws in its body retain their enclosing
function's owner.

Marked and plain scopes agree after demarking each line. Keywords and
initializer literals retain their token kinds. Import metadata records unique
VM and unstable helper names. `useLinesTagged` and `useLines` format the
imports for the concrete module. Operations requiring an unavailable runtime
return an error with a reason and detail. The input contract is well-formed
prepared IR; graph shape and invocation admission belong to the adapter.

Naming, expression spelling and continuation spelling use explicit work
stacks. Final value regions share a lexical Rust block while retaining their
ordered definitions and final transfer. Proofs exercise 20,000-node unary,
binary, property-continuation and final-region trees, including regions with
required definitions. This depth guarantee covers admitted prepared IR;
separate raw graph admission retains its own domain.

Function item wrappers belong to the [compiler](../../compiler/rust/module.f.js)
and [corpus generator](../../nanvm/rust/module.f.js). Their precise
`clippy::if_same_then_else` allowance preserves condition evaluation when
source arms happen to agree. Item formatting attributes also belong there;
the serializer performs no branch simplification or temporary placement.

`&&`, `||` and `??` are written as `Any::logical_and`, `Any::logical_or`
and `Any::nullish_coalescing`, each with its right operand a thunk that the
method establishes only where the left operand does not decide the result,
as `Any::conditional` does for the arms of `?:`.
