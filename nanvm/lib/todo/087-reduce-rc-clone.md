## 87. Borrow `Any` for read-only operations

**Priority:** P3
**Status:** wip

### Problem

The original inspection APIs consumed the operand even when they only read
it. Callers that retained a value, or read it from a borrowed container,
had to clone it first. Cloning and dropping an owned string, bigint or
container can increment and decrement a reference count.

Inspection matches on `&Any` to borrow a payload in place. A match on an
owned `Any` can move its payload. Coercions and arithmetic accept views
when the caller retains an operand.
[Value API](../src/vm/any/mod.rs) · [Coercion dispatch](../src/vm/dispatch.rs).

### Proposal

Use `&self` and `VAny` where an operation only reads its operands. Keep
the representation behind the operation so storage can evolve without
changing its callers.

Use view operators so callers can write `a.view() + b.view()`.
Keep ownership-taking paths where they transfer values into containers,
captures, or results, or let a conversion reuse an owned value. Clone at the
point an independent owned value is actually needed.

Measure workloads with both borrowed and owned operands before making
performance claims.

### Tasks

- [x] Pass borrowed arguments to native members and generated member calls.
      Measure time and retain and release counts.

- [x] Borrow Values slots, tryFold inputs and state, reference map lookups
      and native Math arguments. Measure retain and release calls and time.

- [x] Audit `Any` operations and their callers for borrowing versus ownership
      transfer; choose a small first scope of inspection operations.
- [x] Design and implement borrowing through the VM inspection path.
- [x] Convert inspection operations and their consumers together, removing
      clones rather than relocating them; support logical negation of `&Any`.
- [x] Verify value semantics and operand reuse with tests that count
      value and payload clones during borrowed inspection.
      [Inspection tests](../src/vm/any/inspection_test.rs).
- [x] Extend borrowing to coercions and arithmetic where it simplifies their
      ownership contract; assess borrowed binary operators and verify errors.
- [x] Emit direct local borrows for conditions, logical negation, `typeof`,
      and `instanceof` in the Rust serializer.
- [x] Compare representative workloads if claiming a performance improvement,
      including callers that retain operands and callers that can move them.
- [x] A call borrows its callee and its arguments: a slot of a frame or of
      the arguments is read by reference, a value is called by reference,
      and the Rust serializer writes both as borrows at a call
      ([where the clones are](#where-the-clones-are)).
- [x] An inspection borrows a slot: a condition, `typeof`, `!` and
      `instanceof` over a parameter or a capture read it where it is.
- [x] Borrow immutable locals before computed operands in calls, member
      access and comparisons. Keep snapshots of mutable slots. Measure
      generated clones, retain and release calls and tokenizer time.
- [x] Member access borrows its receiver: `dot`, `option_dot` and
      `member_present` take `&self`, a property step holds a borrowed
      receiver until a later step of its chain makes one, and the Rust
      serializer writes the receiver of a `.` or a `?.` as a borrow.
- [x] Lend array elements, the index and the receiver to iteration and fold
      callbacks. Sort views of the elements and keep each output value once.
- [x] A known member call borrows its receiver. A chain keeps a temporary
      receiver alive while the arguments are evaluated.
- [x] `||` and `&&` test the operand they hold. Each tested a copy of it
      ([what makes a copy](#what-makes-a-copy-and-what-reads-it)).
- [x] `===` and `!==` borrow their operands, and one that is the condition
      of an `if` is a Rust `bool`
      ([a comparison that borrows](#a-comparison-that-borrows)).
- [x] Borrow generated tryFold arguments and avoid allocating an argument array.
- [x] Borrow string patterns, replacement callbacks, split limits and spread callees.
- [x] Borrow loop snapshots when every overwrite immediately continues the loop.
- [x] Borrow consecutive loop updates, while snapshots and supplied operands.
- [x] Borrow logical operands and return a view when both alternatives can lend.
- [x] Borrow object and array spread sources and inline destructuring receivers.
- [x] Drop unused runtime captures, coalesce repeated references and move last-use captures.
- [ ] Use a Rust `bool` for comparisons under `||` or `&&` and remaining
      relational guards of a `while` where a condition reads them.
- [x] A statement takes the local it stores where nothing else reads that
      local: a write of a loop's slot, a slot's initial value, and the
      result read out of a slot
      ([a local that is taken](#a-local-that-is-taken)).
- [x] Borrow loop snapshots used only by straight-line calculations before
      the slot is written.
- [x] A relational operator and a number key borrow their operands.
- [x] A read of an element or of a property lends the value it finds to a
      reader that only looks at it: a `ViewAny`
      ([a value seen where it lives](#a-value-seen-where-it-lives)).
- [x] Borrow loop snapshots across branches and nested calls where every
      path finishes reading the old value before the write. Measure
      tokenizer time and retain and release calls.
- [x] Generate borrowed inputs for arithmetic, comparisons, numeric
      conversions and computed number keys.
- [x] Borrow arrays in the destructuring preamble `isArray(a) ? a : [...a]`.
      Measure generated clones, retain and release calls and tokenizer time.
- [x] Move owned function locals at their last read in returns, arrays,
      object properties and closure captures. Measure generated clones,
      retain and release calls and tokenizer time.

Truthiness, type checks and equality read a `ViewAny<'_>`; `is_nullish`,
`is_nan` and formatting inspect borrowed values. `defined` borrows for the
check before returning ownership. Consuming coercions and arithmetic remain
available for ownership transfers. The Rust serializer reads immutable
locals in place even when a later operand is computed. A mutable slot
can still need a snapshot before that computation.

Native Rust now elides top-level aliases of immutable locals and moves a final
unconditional read into a closure frame or array. A snapshot that spans a write and a read
after a module-level memo still keep their values.

A call sees its callee: `call` and `call_args` are methods of a
`ViewAny<'_>`, and the code of a function receives the function called as a
`ViewFunction<'_>`. A slot of a frame or of the arguments has two reads.
`Values::item` and `Any::view_argument` lend a slot. A capture kept
past the call uses `.to_any()`, and `Any::argument` keeps an argument. The Rust serializer passes a
view of a slot to a call, as its callee or as an argument, and reads the
runtime the same way.

Member access sees its receiver: `dot_key`, `dot_index`, their `option_`
forms and `member_present_key` and `member_present_index` are methods of a
`ViewAny<'_>`. A property step holds the view its chain opened on, or the
value an earlier step made. A known member binds a view of the receiver.
Native member calls take `Values`. Generated fixed arguments borrow their
owners inside the call closure, so temporary results live through dispatch.
A spread lends its array storage. Dynamic callers can lend a key with
`dot_view` or `option_dot_view`. Array callbacks
borrow the element, index and receiver. A fold also borrows its initial
accumulator until the first callback produces a new value. Sorting moves
views through the merge and keeps each element once in the output.
Generated `entry` and `hasEntry` borrow both arguments.

The Rust serializer lends a known place to numeric coercions, computed
number keys, comparisons and arithmetic. Two computed operands can still
move. A loop guard comparing the slot to a literal can read it directly,
as can a single update like `x = x + x`. For a named snapshot, the
serializer counts the reads consumed by calculations and fixed calls,
including calls nested in larger expressions. It follows each branch
separately, stopping at a write or nested statement block and leaving
the code after a join uncounted. The snapshot can borrow when that
count accounts for every read. It can also borrow through the final
write of a `while` body or when every overwrite ends the iteration.
For consecutive writes before `continue`, each later assignment must
read a value independent of the overwritten slot. An alias or property
that still needs the old value keeps the snapshot owned.

Strict equality and inequality in a `while` guard produce a Rust `bool`.
A comparison of a fixed property against a literal can borrow its
receiver. Shared harness values and linked built-ins lend their values
for inspection and keep the owned spelling for storage and captures.

For `a && b` and `a || b`, a stable left operand can lend its value.
If the right operand computes a new value, the VM keeps the left only
on the short-circuit path. When both alternatives lend, the result is
a `ViewAny` until a consumer needs to keep it. A temporary left operand
can move into the owned operation. A slot that the right operand might
overwrite still needs a snapshot.

The remaining copies fall into three groups.

- A conversion that returns its input, such as `String(s)` on a string,
  must keep that result. Spread calls and pattern replacement can also
  keep operands.
- A local read before a possible write needs a snapshot until the compiler
  proves the write cannot affect it. This includes loop slots and arguments
  evaluated after the receiver.
- An escaping result, a stored element and a captured value need an owner.
  Moving the last use can still avoid a copy. An immediate read through
  `Values::view` or `Values::present` needs none.

### Where the clones are

The compiler compiled to Rust and built in release mode is 3 to 20 times
slower than the same compiler under Node. A profile of it compiling
`fjs/types/list/module.f.js`, 18 seconds and 9,074 samples:

| Where the time goes | Share |
| ------------------- | ----: |
| `Any` cloned and dropped | 21.5% |
| the compiler's own generated code | 16.0% |
| calls: argument reads, frames, dispatch | 15.8% |
| member and index access | 13.8% |
| operators and coercions | 12.5% |
| `malloc` and `free` | 8% |
| arrays, objects and strings built | 6.5% |

Five sixths of the time is in the VM, and the largest part of that is
reference counts. With call stacks, on `fjs/types/btree/find/module.f.js`,
a clone is made by

| | Share of the time in `Any::clone` |
| --- | ---: |
| a read of a slot, `Values::item` | 43% |
| generated code, `.clone()` | 32% |
| an array or an object being built | 14% |

A slot of a frame or of the arguments is read as an owned value, and most
reads only look at it. The compiler as Rust has 37,823 reads of a frame slot
and 18,597 of an argument. Of its 15,159 calls of a value, 12,158 clone the
callee out of a frame slot to call it, since a call consumes its callee, and
9,205 arguments are read as a copy, lent to the call and dropped. Member
access takes its receiver owned in 19,383 places.

### A call that borrows

With the callee and the arguments of a call borrowed, the compiler as Rust
lends 20,300 of its 56,400 slot reads: 16,162 of a frame slot, 12,166 of
them a callee, and 4,138 of an argument. A local callee is borrowed in
place 1,051 times and still copied 770 times. Seconds to compile one module,
the best of three runs, and of two for the last:

| Module | Before | After | Gain | Node |
| ------ | -----: | ----: | ---: | ---: |
| `fjs/types/btree/find` | 4.46 | 4.30 | 1.04× | 1.56 |
| `fjs/types/list` | 17.81 | 16.59 | 1.07× | 2.60 |
| `fjs/text/utf16` | 26.51 | 24.56 | 1.08× | 3.35 |
| `fjs/ebnf` | 57.68 | 54.25 | 1.06× | 5.35 |
| `fjs/crypto/sha2` | 61.42 | 59.48 | 1.03× | 5.75 |
| `fjs/compiler/tokenizer` | 344.5 | 330.3 | 1.04× | 19.46 |

The output is the same as Node's for all six, apart from generated numbers.
The executable grew from 65.5 to 69.8 MB.

Calls were the smaller part of the cost. `Any::clone` is still a tenth of
the time, and on `fjs/types/btree/find` a clone is now made by

| | Share of the time in `Any::clone` |
| --- | ---: |
| generated code, `.clone()` | 37% |
| a slot read to keep, `Any::argument` and `Values::item` | 34% |
| an element of an array, `Array::item` | 14% |
| a property of an object, `Object::own_property` | 9% |

Of the 36,100 slot reads that still return a value, about a third put it in
an array or a frame, which keeps it. 8,849 hand it to member access as the
receiver, which only reads it: the largest group left that needs no copy.

### A receiver that is borrowed

With the receiver of a member access borrowed, the compiler as Rust borrows
16,637 receivers it copied before: 8,559 locals in place, 5,299 arguments
and 2,779 frame slots. 36 locals are still copied, each ahead of a computed
key or a later step. Its `.clone()` count fell from 35,475 to 26,887, and
its slot reads that return a value from 36,140 to 28,048. Seconds to compile
one module, the best of three runs, and of two for the last:

| Module | Before | After | Gain | Node |
| ------ | -----: | ----: | ---: | ---: |
| `fjs/types/btree/find` | 4.00 | 3.97 | 1.01× | 1.46 |
| `fjs/types/list` | 17.09 | 17.39 | 0.98× | 2.81 |
| `fjs/text/utf16` | 24.37 | 22.49 | 1.08× | 3.15 |
| `fjs/ebnf` | 55.55 | 54.06 | 1.03× | 5.74 |
| `fjs/crypto/sha2` | 60.27 | 58.13 | 1.04× | 5.47 |
| `fjs/compiler/tokenizer` | 327.3 | 322.8 | 1.01× | 19.76 |

The differences are inside the spread of the runs: three runs of one
executable on `fjs/types/btree/find` took 4.00, 4.01 and 5.38 seconds. Nine
more runs of each executable on the three shorter modules, interleaved, as
median CPU seconds:

| Module | Before | After | Gain |
| ------ | -----: | ----: | ---: |
| `fjs/types/btree/find` | 3.89 | 3.91 | 1.00× |
| `fjs/types/list` | 15.24 | 15.06 | 1.01× |
| `fjs/text/utf16` | 24.13 | 23.67 | 1.02× |

A borrowed receiver is worth between nothing and two percent. The output is
the same as Node's for all six, apart from generated numbers. The executable
grew from 69.8 to 72.2 MB.

### Where the time is now

Node spends about a second loading the compiler before it compiles a module,
and the executable 0.03 seconds. On the work after that, the executable is 8
to 17 times slower than Node across the six modules.

A profile of the executable compiling `fjs/compiler/tokenizer` after both
changes, 323 seconds and 32,870 samples, by what the generated code called:

| Where the time goes | Share |
| ------------------- | ----: |
| the generated code itself | 20.0% |
| a property or an element read | 19.4% |
| a call, outside its callee | 13.0% |
| a clone or a drop called directly | 11.5% |
| operators and coercions | 8.8% |
| an array or an object built or spread | 7.1% |
| an argument or a capture read | 5.4% |
| a closure made or dropped | 2.7% |

`Any::clone` is 10.6% of that run and the drop of an `Any` 7.2%. On the same
module before either change they were 11.1% and 6.0%, so the copies that
cost are still there. A clone is now made by

| | Share of the time in `Any::clone` |
| --- | ---: |
| generated code, `.clone()` | 33% |
| an element read out of an array, `Array::item` | 31% |
| a parameter read to keep, `Any::argument` | 17% |
| a capture read to keep, `Values::item` | 13% |

A clone or a drop is the leaf of 21% of the samples. With every one of them
gone the executable would be 1.27 times faster: reference counts are not
what separates it from Node.

The largest single operation is the plain read of a property or an element,
`(Any::dot(&a, key).end())?`: about a sixth of the run. It opens a chain
step, which holds a receiver and a key for the call or the later step that
may follow, and a plain read has neither.

### What makes a copy, and what reads it

The numbers of this section were taken at `b4802649`, a commit of the
branch that made throws panics and merged as `ada1610f`.

A profile of the executable compiling `fjs/compiler/tokenizer`: 218 seconds
and 21,578 samples. `Any::clone` is the leaf of 11.1% of them and the drop of
an `Any` of 9.5%. A copy is made by

| | Share of the time in `Any::clone` |
| --- | ---: |
| generated code, `.clone()` | 24% |
| a parameter read to keep, `Any::argument` | 18% |
| an element read out of an array, `Array::item` | 16% |
| a capture read to keep, `Values::item` | 14% |
| `\|\|` and `&&`, which test a copy of their left operand | 5% |
| a property read out of an object, `Object::own_property` | 3% |
| the rest of the VM | 20% |

Whatever made it, the copy then goes to

| | Share | What it needs |
| --- | ---: | --- |
| `===` or `!==`, as an operand | 12% | a reference |
| a borrow: `&x.clone()`, `&Any::argument(..)`, `&a[i]` | 10% | a reference |
| a local bound to an element, a property or a parameter | 8% | a reference, where the local is only read |
| `\|\|` or `&&`, for the test | 5% | nothing |
| a relational or an arithmetic operator | 2% | a reference |
| a loop's slot: the snapshot at the head, a write, the initial value | 7% | a move |
| a closure, an array or an object that stores a local | 5% | a move, at the local's last read |
| the value of a branch | 4% | what its reader needs |
| a closure, an array or an object that stores a capture, a parameter or an element | 17% | the copy: it is a new owner |
| the VM | 20% | |
| not classified | 10% | |

A reference answers about 37% of the copies and a move at most 12%. The two
are told apart by what a local is bound to. One bound to a place, which is a
parameter, a capture, an element or another local, can be a reference, and
needs a copy only where it is stored. One bound to a computed value owns it,
lends it to each reader and moves it into the last place that stores it.
`let x: &Any = &f();` is valid Rust and makes every local a reference, but
nothing can move out of it.

The drop of an `Any` is called by

| | Share of the time in the drop of an `Any` |
| --- | ---: |
| generated code | 38% |
| `\|\|` and `&&`, the copy they tested | 10% |
| `strict_eq` and `strict_ne`, their two operands | 8% |
| the VM, most of it a container freed | 44% |

Of the drops generated code calls, 39% are at the end of a condition: the
`Any` a comparison returned, and the copies made to compare. 41% are locals
at the end of their scope and 13% temporaries at the end of a statement.

The compiler as Rust has 26,668 `.clone()` calls, 17,840 of them inside a
function body. It compares with `===` or `!==` 7,093 times, 3,808 of them as
a condition. It borrows a fresh copy of a parameter 1,080 times and of a
local 1,414 times. Its 1,507 slot writes each store a local that is not read
again.

### A comparison that borrows

`strict_eq` and `strict_ne` take `&Any`, and the Rust serializer gives them
their operands as a call gets its arguments: a slot lent, a local in place,
anything else borrowed where it is computed. A local on the left of a
computed right operand is still a copy, as it is ahead of a computed
argument. Where a comparison is the condition of an `if`, it is `Any`'s own
`==`, a Rust `bool`, with no `Any` made and dropped:

```rust
// before
if Any::to_boolean(&strict_eq(_b2.clone(), Nullish::Undefined.to_any())) {
if Any::to_boolean(&Any::argument(_args, 0)) {
// after
if Any::eq(&_b2, &Nullish::Undefined.to_any()) {
if Any::to_boolean(&Any::lend_argument(_args, 0)) {
```

### A local that is taken

A transfer into the slots of a loop makes every next value before it writes
the first slot, so each value has a local of its own, and the write is the
only reader of it. A slot's initial value is made the same way, and the
result of a loop or of a branch is read once, out of the slot it was written
to. Each of those reads copied the local and left the original to be dropped
at the end of the block.

The Rust serializer counts the reads of every binding while it names them. A
`define`, a `slot`, a `write` or the initial value of a `while` that stores
a local whole takes it where that count is one and the statements before it,
in the same list, declare the local. The two are then in one Rust block, so
no loop repeats the read without the declaration:

```rust
// before
let mut _b889: Any = _b887.clone();
_b889 = _b892.clone();
let _b737: Any = _b891.clone();
// after
let mut _b889: Any = _b887;
_b889 = _b892;
let _b737: Any = _b891;
```

The count is of the values that read a binding, whatever each is spelled as,
so a read that borrows in place counts with the rest and a move is never
made ahead of one. A wrong move would not compile. Module locals keep
`moduleOwnership`.

Within a function, a return, array element, object property or closure
capture can take an owned local in the same statement list. Earlier calls
and calculations can finish reading the local before that move. A saved
view, another use in the same expression or a read in another branch
still counts against the move. A loop can take a local it declares on
each iteration. It must keep a local declared outside the loop available
for the next iteration.

### What the three changes are worth

Seconds for the compiler, compiled to Rust and built in release mode, to
compile one module: the best of three runs, and of two for the last. The
start is the executable with throws as panics, at `b4802649`. `||` and `&&`
is that commit with the change to the two operators applied. A comparison
that borrows is `0cc98017` and a local that is taken `3f38c811`, the two
commits as they were before the changes were rebased. Node runs the compiler
of the last commit in its table.

| Module | Start | `\|\|` and `&&` | Gain | A comparison borrows | Gain | Node |
| ------ | ----: | ----: | ---: | ----: | ---: | ---: |
| `fjs/types/btree/find` | 2.28 | 2.24 | 1.02× | 2.12 | 1.06× | 1.22 |
| `fjs/types/list` | 9.00 | 8.82 | 1.02× | 8.36 | 1.06× | 1.84 |
| `fjs/text/utf16` | 13.58 | 13.52 | 1.00× | 12.92 | 1.05× | 2.06 |
| `fjs/ebnf` | 33.03 | 32.33 | 1.02× | 30.61 | 1.06× | 4.55 |
| `fjs/crypto/sha2` | 35.52 | 34.73 | 1.02× | 32.70 | 1.06× | 4.67 |
| `fjs/compiler/tokenizer` | 204.5 | 197.4 | 1.04× | 183.7 | 1.07× | 14.54 |

A local that is taken, measured in a later session against the executable
before it:

| Module | Before | After | Gain | Node |
| ------ | -----: | ----: | ---: | ---: |
| `fjs/types/btree/find` | 2.11 | 2.01 | 1.05× | 1.10 |
| `fjs/types/list` | 8.18 | 7.87 | 1.04× | 1.51 |
| `fjs/text/utf16` | 12.69 | 12.26 | 1.04× | 1.93 |
| `fjs/ebnf` | 29.71 | 28.36 | 1.05× | 3.19 |
| `fjs/crypto/sha2` | 31.62 | 31.01 | 1.02× | 3.50 |
| `fjs/compiler/tokenizer` | 179.8 | 174.0 | 1.03× | 12.06 |

Each gain compares executables run in turn in one session. The machine had
other work on it, more of it during the first session, so the times of the
two tables are not one scale. The output is the same as Node's for all six,
apart from generated numbers. The compiler as Rust went from 26,668
`.clone()` calls to 24,190 and then 21,629, and the executable from 52.1 MB
to 51.9, 53.2 and 52.9.

### A value seen where it lives

Values are immutable and acyclic, so what a container holds lives as long as
the container. A read of it needs no reference counted:

```rust
/// The sixteen bytes of a value an owner keeps for `'a`, or of a constant. `Copy`.
#[repr(transparent)]
pub struct View<'a, T = Any>(Internal, PhantomData<&'a T>);
pub type ViewAny<'a> = View<'a, Any>;
```

`dot(Index)` reads a property as another view with the lifetime of the
first, and `to_any()` is the one place a reference is counted. An inspecting
operation takes a view by value, and a call takes a slice of them. The first
form of the view was an enum of a reference, a constant and one code unit of
a string; with one shape for every value it is that shape.

`dot` reads by the rules the owned read has. What a key names on an indexed
receiver, the name an object knows a key by, and which property of that name
it owns are each written once, for both; `dot` writes only the form of its
answer.

The Rust serializer binds a local as a view where its value is a slot, a
constant, an immutable local, or a property of one of these read by itself,
and a loop variable where every value written to it outlives the loop:

```rust
// before
let _b9996: Any = _b8593.clone();
let mut _b9999: Any = _b9996;
'_loop37: loop {
    let _b4338: Any = _b9999.clone();
    if Any::to_boolean(&Any::logical_and(strict_ne(&_b4338, &Nullish::Null.to_any()), || strict_eq(&Any::dot_index(&_b4338, Index::String(&LITERAL_3)).end(), &_b4340))) {
// after
let _b9996: ViewAny<'_> = _b8593.view();
let mut _b9999: ViewAny<'_> = _b9996;
'_loop37: loop {
    let _b4338: ViewAny<'_> = _b9999;
    if Any::to_boolean(&Any::logical_and(strict_ne(&_b4338.lend(), &Nullish::Null.to_any()), || strict_eq(&_b4338.dot(Index::String(&LITERAL_3)).lend(), &_b4340))) {
```

In the compiler as Rust, 18,187 of 19,385 property reads are view reads,
4,486 locals are views, 47 of them loop variables, and `.clone()` calls go
from 21,553 to 17,102. Seconds to compile one module, runs interleaved on a
quiet machine, the best of three and of two for the last:

| Module | Before | After | Gain | Node |
| ------ | -----: | ----: | ---: | ---: |
| `fjs/types/btree/find` | 1.88 | 1.68 | 1.12× | 1.12 |
| `fjs/types/list` | 7.35 | 6.68 | 1.10× | 1.97 |
| `fjs/text/utf16` | 11.44 | 10.18 | 1.12× | 2.75 |
| `fjs/ebnf` | 26.91 | 23.98 | 1.12× | 4.40 |
| `fjs/crypto/sha2` | 28.72 | 25.69 | 1.12× | 4.81 |
| `fjs/compiler/tokenizer` | 169.05 | 146.49 | 1.15× | 16.26 |

The output of the two executables is the same byte for byte. Peak memory is
3 to 4 MB lower on every module, 21 to 45 MB where Node takes 164 to 268 MB,
and the executable's code went from 26.5 MB to 23.0 MB.

What the work ran into:

- **A read can make a value nobody owns.** A static container holds
  `StaticAny`, `length` is a number and `s[i]` is a new one-unit string:
  hence the `Static` and `Unit` cases.
- **Only a place is a root.** A view of a temporary does not compile, and a
  mutable slot that keeps its own values is no root, since a write would end
  the view.
- **A view of a local that is then moved costs a copy.** `const y = x` stays
  a move where it takes the only read of `x`.
- **A module's locals stay owned.** The module moves each one at its last
  use, which a view would outlive.
- **A loop variable written from what one round declares keeps its own
  copies.** The round's locals end before the next round reads the variable.
- **A 16-byte view is not cheap by itself.** The first `dot` collected an
  optional answer and copied it out at the end, and that copy read what had
  just been written in smaller pieces: over half of the 15 s `dot` took in a
  tokenizer compile. Each case now answers directly, 3.5 ns for an array item
  and 4.2 ns for an object property where it was 9.0 and 9.5, and where the
  owned read takes 14 to 26. A flat view of one tag and one word, which
  travels in two registers, measures the same, so the nested one stays.
- **One rule does not mean one answer.** Letting the owned read keep what
  the view lookup answers, an `Option<ViewAny>` and then `to_any`, puts that
  optional answer back between the lookup and `dot`: a view read took 10.5 ns
  where it takes 3.7, and 8.8 with every reader marked for inlining. A lookup
  generic over the form of its answer avoids the copy, and needed the same
  marks on every reader to come near. So the two reads share the rules, as
  functions that answer with an index or a reference, which travel in
  registers, and each writes the form of its own answer. That measures level
  with two copies: an array, string or constant read is the same, and an
  object read is within the 1 ns one build differs from the next by.

A profile of the tokenizer compile before and after, in seconds, taken
before `dot` answered directly:

| Where the time goes | Before | After |
| ------------------- | -----: | ----: |
| a property read, the chain | 17.4 | 2.4 |
| a property read, the view | 0 | 19.3 |
| `Any::clone` | 20.4 | 14.9 |
| the drop of an `Any` | 26.4 | 21.6 |
| the generated code itself | 37.6 | 24.4 |
| everything else | 92.5 | 90.5 |

The gain is the copy and the drop that no longer happen, in the VM and
around each read in the generated code. `Any` is 32 bytes, set by the
payloads of a function and of a bigint and not by its tags.

### Related

- [Rust Unpack dispatch](./089-rust-unpack-dispatch.md) — the existing dispatch
  design and a separate proposal for compile-time operation tags.
