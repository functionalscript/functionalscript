# From normalized FAST

The lowering of the second to the fifth slices
([todo/slices.md](../todo/slices.md)): a FunctionalScript module's
normalized FAST, as [`edag/to_fast`](../../edag/to_fast/README.md) makes it,
to a module of the [IR](../README.md), for the part of the language that
the first slice admits, for values of unknown kind, which the third reads
through the L0 view, for the loops that the fourth adds, for the
functions that the module does not export, the records and L1's native
rows that the fifth adds, for the module constants that slice 6c adds, the
string literals that 6d adds, the array literals that 6e adds, the
reads of an array at a number key that 6f adds, the `throw` and L1's
error table that 7b adds, the L0 view's `buildArray` that 8b adds, and
the untyped programs that 11a adds, linked with L1.
It reads FAST before
[preparation](../../js/ast/prepare/README.md) adds mutable slots, as
definition.md's
[open question 2](../../../doc/sasha-gil/ir/definition.md#open-questions)
recommends, and as the owner chose to assume on 2026-11-13.

```js
import { unwrap } from '../../types/result/module.f.js'
import { check } from '../check/module.f.js'
import { f64, signature } from '../module.f.js'
import { lower } from './module.f.js'
import { sourceOf } from './testlib.f.js'

const { fast, imports } = unwrap(sourceOf('export const max = (a, b) => a < b ? b : a'))
const ir = unwrap(lower({ max: signature([['a', f64], ['b', f64]], f64) })(fast, imports))
const checked = unwrap(check(ir))
```

## Types come from a table

FAST has no types, so the lowering takes a signature for each exported
function that it lowers, by its name: the names and types of its
parameters and the type of its result, as a TypeScript signature has them.
A `number` is an `f64`, a `boolean` a `bool`, a `bigint` the integer range
that its signature gives it, and a value of unknown kind `any`, which
[L0](../l0/module.f.js) seals; the checker then finds the range of every
result and refuses one wider than a word. A `number` is never an integer
range in these slices.

The table also chooses what to lower. The lowering reads a module's
functions, not its evaluation: of everything else that the module defines,
it reads only what a function that it lowers reads, so L1, which exports
far more, gives only the functions that the slices name as subjects so far
([todo/slices.md](../todo/slices.md)) and what they read.

## What it lowers

| Normalized FAST | The IR |
| --- | --- |
| an exported function that the table names, or a module definition of one | a function, named by its export |
| `define`, `required`; a `block` or an `if` statement of one result | a `let`, of a local named `#0`, `#1`, … by how many locals enclose it; a binding of a local is that local, and a `let` whose body is only its local is its value |
| `['if', c, a, b]`, `?:` | `if_(c, a, b)`: a `match` of a `bool` |
| `['block', b]` | the block's statements as `let`s around its exit's value; a statement that never completes ends the block |
| `return` | the body's value in the tail of a function, and `return_` elsewhere |
| a `loop` statement | a `loop`, labelled `L0`, `L1`, … by how many loops enclose it, whose parameters are locals named as `let`s are |
| `continue` | `next(label, fields)`: a `br` to the loop, anywhere in its body |
| `break`, where it ends the loop's body | the loop's value |
| a call of a function that the function defines, or that the module does not export | its body, inlined where the call stands |
| an object literal of names and values, `{ i: 0, value: 0 }` | a record: a `make` of its keys in their order, `{ i: 0.0, value: 0.0 }`; where every value is of `any` and the module imports Containers (a runtime is given), `{ a, b }`, `Containers.seal` of a `Containers.push_property` of each onto `Containers.begin_object` of their count, cast to `object` (since 8c) |
| `r.k` | `field(r, 'k')`, printed `r.k`; the field's own term where `r` is a record made there whose other fields do nothing |
| any other definition of the module | a constant, `#c0`, `#c1`, … by its place among them, which a term reads as `self.#c0` |
| `undefined`, `null` | `Any.undefined`, `Any.null`: constants of the L0 interface `Any` |
| a string, `"abc"` | a `lit` of `any.only(string)`, `"abc"`, which the module's start function makes once |
| an array literal of values, `[a, "x"]` | its items, each bound to a local first where it does something, then `Containers.seal` of a `Containers.push` of each onto `Containers.begin_array` of their count |
| `a[0]`, `a[Number(k)]` of an array | the integer of `u(31)` that the key holds, named `a.index`, then `Containers.item(a, a.index)` where it is less than `Containers.length(a)`, and `Any.undefined` where it is not or the key holds no integer, by L1's `get` |
| `v.x`, `o[0]` of sealed `any` (not array-only at a number) | `self.get(v, "x")` / `self.get(o, from_f64(0))` where the table names `get`; otherwise refused |
| a `number`, a `bigint`, a `boolean` | a `lit` of `f64c`, a `lit` of its own range, a variant of `bool` |
| a `bigint` literal where a value of `any` is wanted, and a `bigint` that no 64-bit word holds | `Native.stringToBigInt("<its decimal text>")`, [L1's native row](#l1s-native-rows), which makes the value of `any` |
| `+`, `-`, `*`, `/` and the negation of `bigint` literals in a program | L1's body, each operand boxed: the range of the IR's answer may be one that nothing boxes, or a word may not hold it |
| `+`, `-`, `*`, `/`, `<`, `<=` | `add`, `sub`, `mul`, `div`, `lt`, `le` |
| `a % b`, `a >> b`, `a & b` of two floats | `Native.numberRemainder(a, b)`, `Native.numberShiftRight(a, b)`, `Native.numberAnd(a, b)`, [L1's native rows](#l1s-native-rows) |
| `a > b`, `a >= b` | `lt(b, a)`, `le(b, a)`, with `a` bound to a local first where it does something |
| `a === b`, `a !== b` | `eq`, `ne` of numbers; of two booleans, `if_(a, b, not(b))` and `if_(a, not(b), b)` |
| `-x` | `neg(x)` of a float, `sub(0, x)` of an integer |
| `!x`, `Number(x)` | `not(x)` of a `bool`; `float(x)` of an integer, and `x` of a float |
| `Math.sqrt(x)`, `Math.abs(x)` | `sqrt(x)`, `abs(x)` |
| a call of an exported function, or of the function itself | a `call` of `self` |
| `throw x` | `Functions.throw(x)`, which answers `never` and may fail |
| `error.k` of [L1's error table](../../wasm/runtime/l1/error/module.f.js), where the runtime names that module | a `lit` of `any.only(string)` of its text, which `errorTable` reads from the module's FAST |

## Functions that the module does not export

A function that the module does not export has no signature in the table,
so the lowering inlines it at each call, as it inlines a function inside a
function, which the owner chose on 2026-11-13. Each copy is typed by what
its call gives: in [`helpers.f.js`](./helpers.f.js), `twiceInt` takes a
`u(8)` at one call and a `u(16)` at the next. Its captures are what the
module's bindings are: a function that the table names is a `call` of
`self`, a name of the runtime is itself, and another function that the
module does not export is inlined in its turn. L1's `stringIndex` reads
`digit` so.

An inlined call follows JavaScript in its arguments from the function's
`length` on. A parameter past the `length`, one with a default, that the
call gives no argument for is `undefined`, and an argument past the
parameters is lowered where it stands and stands for none of them. A
function does not say whether its source wrote a parameter that nothing
reads, so `(a, b = undefined) => a` is `a => a` here, and `g(a, a)` is a
call of either. Fewer arguments than the `length` are refused.

A function that calls itself, by its own name or through others, would be
inlined forever, so it is refused; normalized FAST has already made a loop
of one that calls itself in its tail. The other reading of the slice, a
function of the module typed once from its call sites, would need its calls
to agree on their types, and no note settles how. A program is the
exception: there, a function of the module that calls itself, not last,
and that the module does not export is a function of the IR, `#h0`, `#h1`,
… in the order of its definitions, of `any` alone, as an untyped export
is. It is lowered only where something that the module keeps calls it, so
a definition that nothing calls is not lowered at all, and no export names
it.

## Records

An object literal whose entries are names and values, and not all of
`any`, is a record (where all are and a runtime is given, so the module
imports Containers, 8c makes a Containers object): a
product of its keys in their order, `make` in the IR, and `r.k` is a
`field` of it. A record stays in its function, as a local, a loop's
parameter or the value of a branch: the checker refuses a product in a
signature, so a function that returns a record is refused, and one that
takes one is inlined, where `p.x` of a record made at the call is the
field's own term. L1's `stringIndex` keeps the state of its loop in a
record:

```js
let r = { i: 0, value: 0 }
while (r.i < n && r.value >= 0) {
    const d = digit(unit(s, r.i))
    const value = d < 0 ? -1 : r.value * 10 + d
    r = { i: r.i + 1, value: value > 0xffff_ffff ? -1 : value }
}
return r.value
```

```
(
    loop L0 (#1: { i: f64, value: f64 } = { i: 0.0, value: 0.0 })
        …
        br L0 { #1: { i: add(#1.i, 1.0), value: if lt(4294967295.0, #3) then -1.0 else #3 } }
    …
).value
```

A loop's parameter that is a record widens each float field to `f64`, and
is refused where a field is an integer range. Two records of the same keys
in another order are of two types, which no one type holds, so
`c ? { x: a, y: 1 } : { y: 1, x: a }` is refused.

In a program, [D1](./d1/module.f.js) decides first, over the program's
FAST and before any function is lowered, which object literals need to be
objects: one that reaches where a value of `any` is needed (an array, a
call that is not inlined, a result, a comparison of identity, a spread, a
throw), that joins another of another shape, or that a field of such an
object holds. It tells a function that the lowering inlines apart by its
call (call strings of depth 1), as the lowering makes the literal once per
call. The lowering asks [D1 by bodies](./d1/bodies/module.f.js), which
decides as D1 does and reads each function's body once; D1 itself keeps
the report of reasons and paths. A literal that it decides is an object, and whose fields box, is
the object where it stands, once each time it is evaluated; the others are
what the rules above make of them, which may still make an object (a
closure's frame, a loop's parameter of `any`). D1 only adds objects. A
literal that D1 did not see is an object, and so is every literal where
its solver runs past its budget. D1 is on by default; `runtime.d1` sets
the depth and the budget, or is `false` for the rules alone; the lowering answers what D1
counted (`lowerMade`'s `d1`). [`identity.f.js`](./identity.f.js) holds
its witnesses, which the host proof runs as WASM against JavaScript.

## Loops, and functions inside functions

Normalized FAST makes a function of each loop of the source and calls it
once, and a call of a function itself in its tail is a loop already. The
lowering inlines a function inside a function at each call: its parameters
stand for the arguments, a term that does nothing as itself, such as a
local, a literal or a record of them, and anything else bound to a local
first, in their order; its captures stand for what they read where the
call stands; and the `return` that ends its body is its
value. [definition.md's rule 5](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)
lifts such a function to the module instead. Inlining needs no closure
conversion and no new function, and is exact, since the function reads
nothing but its parameters and its captures, which stand for the same
values where it is called; it gives one copy of the body for each call.

Each argument is lowered where it stands, after the locals of the
arguments before it are bound, so the locals that it binds itself are
named past them: in `mid(a + 1, sq(b + 1))`, `a + 1` is `#0`, and the
locals of `sq(b + 1)` start at `#1`. The arguments of the view's
functions of more than one argument, `unit`, `same`, `concat`,
`substring` and `item`, and of a native row are lowered so too.

The normalization puts a definition that only one function reads in a
block around that function: a `const` that only a loop reads, or an import
that only one function of the module reads. The lowering reads the
function past such blocks, and their statements stand where the function
is defined, as locals of the function around it or as bindings of the
module.

```js
export const steps = a => {
    const limit = a * 2
    let i = 0
    while (i < limit) { i = i + 1 }
    return i
}
```

```
fn steps(a: f64) -> f64 =
    let #0 = mul(a, 2.0)
    loop L0 (#1: f64 = 0.0)
        if lt(#1, #0) then br L0 { #1: add(#1, 1.0) } else #1
```

A loop's parameters are locals of the types of their first values, a float
widened to `f64`, since a later round may give any float, and so is each
float of a record. An integer range
is refused, since no bound holds what a later round may give it. JavaScript
counts with numbers, so a loop's counter is an `f64`, and `unit` reads the
integer that it holds exactly.

```js
export const f = a => {
    let i = 0
    while (i < a) { i = i + 1 }
    return i
}
```

```
fn f(a: f64) -> f64 =
    loop L0 (#0: f64 = 0.0)
        if lt(#0, a) then br L0 { #0: add(#0, 1.0) } else #0
```

A loop of more than one variable has a parameter for each, and the code after
it is where the loop ends. Where normalized FAST answers that code with the
variables in an array that it reads by index, `s[0]`, as it does after a loop
of two breaks, the loop is refused: an array holds values of `any` only, where
a counter is a number. A record of them, as `stringIndex` keeps, is one
variable.

## The L0 view

The caller names the runtime, the specifiers by which the module imports
the [L0 view](../../wasm/runtime/l0/module.f.js) and
[L1's native rows](../../wasm/runtime/l1/native/module.f.js), since the
lowering resolves no path, and the module then imports
[the interfaces of L0](../l0/module.f.js) and
[of the rows](../native/module.f.js). Every function of the view that it
reads takes a value of `any` first, but `fromUnit`, which takes a unit,
and `buildArray`, which takes a count.

| The L0 view | The IR |
| --- | --- |
| `kind(v)` | `float(Any.kind(v))` |
| `UNDEFINED`, `NULL`, …, `FUNCTION` | the tag, a `lit` of `f64c` |
| `asBoolean(v)`, `asNumber(v)`, `asString(v)`, `asArray(v)` | a `cast` of `v` to `boolean`, `number`, `string` or `array`, whose arm calls `Any.to_bool` or `Any.to_f64`, or is `v.string` or `v.array`, and a trap for the other kinds; `v` itself where it holds no other kind, and refused where it never holds the kind |
| `length(v)` | `float` of a `match` of `v`: an arm for each module of L0 that has a `length`, and a trap for the kinds that none takes; a call where one module takes every kind that `v` holds, `String.length(v.string)` |
| `unit(s, i)` | `float` of a `cast` of `s` to `string`, whose arm reads the integer of `u(31)` that `i` holds, with `exact`, and calls `String.unit`; it traps (`'inexact'`) where `i` holds none |
| `same(a, b)` | a `cast` of each to `array`, `object` and `function`, named `a.same`, around `Any.same(a.same, b.same)` |
| `fromUnit(c)` | `String.from_unit` of the integer of `u(16)` that the float `c` holds, with `exact`, named `c.unit`; it traps (`'inexact'`) where `c` holds none |
| `concat(a, b)` | a `cast` of each to `string`, named `a.string`, around `String.concat(a.string, b.string)` |
| `substring(s, start, end)` | a `cast` of `s` to `string`, whose arm reads the integers of `u(31)` that `end` and then `start` hold, as the view does, named `s.end` and `s.start`, and calls `String.substring` |
| `item(v, i)` | a `cast` of `v` to `array` and `object`, named `v.item`, whose arm reads the integer of `u(31)` that `i` holds, named `v.index`, and calls `Containers.item`; `v` itself where it holds no other kind |
| `buildArray(n, s, next, at)`, with arrow literals of at most one parameter as `next` and `at` | the integer of `u(31)` that `n` holds, with `exact`, named `B0.n`, then a `loop`, labelled `B0`, `B1`, … by its depth, as a `let`'s local is numbered, of `B0.b: builder = Containers.begin_array(B0.n)`, `B0.s`, the state, and `B0.i: f64`, the count of items pushed: each round pushes what `at` answers for the state, then, before the last item, steps the state by `next`, and the round after the last is `Containers.seal(B0.b)`; the callbacks' bodies are inlined, as a function that the module does not export is |

`fromUnit`, `concat` and `substring` answer a string and `item` a value of
any kind, which the caller owns: L0 makes them, or counts them once more
([l0-design.md §10](../../../doc/sasha-gil/wasm/l0-design.md#10-lifetime-reference-counting-borrowed-arguments-owned-results)).
The lowering writes the plain stage, which neither copies nor drops one,
and the [lifetime pass](../lifetime/module.f.js) writes the owned stage,
which drops each where its scope ends.

JavaScript reads a tag and a length as numbers, so each is a float, and
the operators on them are a float's: L1's `kind(v) === NUMBER` is
`eq(float(Any.kind(v)), 3.0)`. An arm names the operand at its kinds after
the operand and the kind, `v.number`, or after the module of L0, as
`length`'s arms do: `v.string`. Where the operand is no local, the
function's name stands for it. JavaScript reads every argument of `unit`,
`substring` and `item` before the view casts any, so each that does
something is bound to a local first, in their order.

A cast narrows the rest of its block, as
[definition.md's rule 4](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)
says. Where the first thing that a definition does is a cast of a local
that holds other kinds too, `asString(a)` say, a `cast` of that local wraps
the definition and the rest of the block, which read the local as
`a.string`: a cast of it there is the value itself, and its `length` is
String's. L1's `const n = length(asString(a))` narrows `a` so for the rest
of `stringEquals`. A cast after something else that the definition does
narrows nothing, since that would move the cast's trap before it.

A cast of a value that never holds its kind would always trap, so it is
refused with the kinds that the value holds: `asNumber` of a local that
`asString` has narrowed is `asNumber of any.only(string): asNumber takes a
number`. So are `unit` and `substring` of a value that is never a string,
`item` of one that is never an array or an object, and `length` of one
whose kinds have none. A unit or an index that is no float is refused
too.

## L1's native rows

A row's arguments are cast to the kinds that it takes, as `unit`'s string
is: `bigintEquals(a, b)` of two values of `any` is a `match` of `a` to
`bigint`, then of `b`, around `Native.bigintEquals(a.bigint, b.bigint)`.
JavaScript reads every argument before the row checks any, so an argument
that does something is bound to a local first, in their order; a local
that two arguments read is cast once, and one that holds no other kind is
not cast. L0's `same` is cast in the same way.

`%` of two floats is the row `numberRemainder`, since WASM has no
instruction for it. In linked programs, the numeric path handles two positive
32-bit unsigned integers in IR: it truncates their quotient, multiplies back,
and subtracts. Other numeric inputs retain the native row, including signed
zero and fractional operands. L1's `numberIndex` tests `n % 1 === 0`, which is
`eq(Native.numberRemainder(n, 1.0), 0.0)`. A module lowered without the
runtime imports no row, so it refuses `%`, and `%` of integers is refused
as their division is.

`>>` and `&` of two floats take the IR's own `shr` and `and` where
JavaScript's `ToInt32` keeps both operands as they are and an operator of
unsigned integers answers the same: a left operand that is an integer in
`[0, 2^31 - 1]`, and a right one in `[0, 31]` for `>>` or in
`[0, 2^31 - 1]` for `&`. A `-0` passes as `0`, whose answer `+0` is
JavaScript's too. Every other pair, a negative, a fraction, NaN or a larger
integer, takes the row `numberShiftRight` or `numberAnd`.

## Constants

Each definition of the module that is not a function is a constant, named
for its place among them, `#c0` first, whose term reads only the
constants before it: the IR's derived `init` evaluates them once, in their
order
([L0 design §20](../../../doc/sasha-gil/wasm/l0-design.md#20-a-program-is-one-module-with-an-init-export)),
and a function borrows each one that it reads. A constant's term is
lowered as a function's body is: it may call a function of the module or
inline one that the module does not export, and reads an import itself
where the normalization writes the read there, as it does `-NUMBER`. The
module keeps the constants that its functions read, and a program those
whose value may throw as `init` evaluates it, themselves or through the
constants that they read, in their order. Only a primitive, a reading,
a function, an operation without operands, and an array or an object of
such, with no spread and no computed key, is taken not to throw: a
program evaluates any other constant though no function reads it, as
JavaScript does, and is refused where the lowering refuses the
constant.

```js
const half = 1 / 2
const quarter = half * half
export const f = a => a * quarter
```

```
const #c0: f64 =
    div(1.0, 2.0)

const #c1: f64 =
    mul(self.#c0, self.#c0)

fn f(a: f64) -> f64 =
    mul(a, self.#c1)
```

`undefined` and `null` are constants of `Any`, which the host makes
([L0 design §3](../../../doc/sasha-gil/wasm/l0-design.md#3-constants-imported-immutable-globals)),
so a module lowered without the runtime refuses them. A string is a
literal that String makes, which the module's start function makes once
([L0 design §6](../../../doc/sasha-gil/wasm/l0-design.md#6-literals-built-once-at-start-up)),
so a module lowered without the runtime refuses it too. A definition of
the module that holds one is no constant: the normalization writes the
literal where a function reads it, and a function borrows it, as it
borrows a constant. An array literal is a value that Containers' builder
makes
([L0 design §8](../../../doc/sasha-gil/wasm/l0-design.md#8-containers-a-builder-handle-then-seal)):
its items first, each lowered where it stands as the arguments of a call
are, so that the builder begins only once each is a value, and nothing
between `begin_array` and `seal` traps or leaves while the builder, which
is linear, is open. An item is a value of `any`, so a number and a boolean
are refused until they are values too, and a module lowered without the
runtime refuses an array. A definition of the module that holds one is a
constant, which `init` builds. A read of an array at a number key,
`a[0]` or `a[Number(k)]`, follows L1's `get` for that case: the receiver,
then the key, each lowered as an argument is, then the item where the key
is an integer from `0` up to the array's length, `-0` reading `0`, and
`undefined` where it is anything else, a fraction, a NaN or past the end.
The receiver is an array alone, `any.only(array)`, keeps that path. A sealed
`any` of another kind is a call of the module's `get` where the signature
table names it (slice 10a); without `get`, that read is refused. So
[L1's `typeOf`](../../wasm/runtime/l1/module.f.js) lowers from its text:
its `typeNames` is a constant that `init` builds, read at `kind(v)`. A definition of
`Math.abs` or `Math.sqrt`, which the normalization writes where a
constant calls one, is that operator. A constant of a record is refused,
since no global holds one, and so is a read of a constant before its
definition, which normalized FAST never writes. A function that reads a
constant that the lowering refuses is refused with its reason, after the
constant's name: `f: #c0: g has no signature`.

## Operators

Where JavaScript has one operator for two types, the operand's type picks
the IR's: the lowering asks the [checker](../check/module.f.js) for it,
with `typeOf`, in the scope where the term stands. `&&`, `||` and `??` are
lowered as the conditional each selects with, the left value named once:
the right operand is an arm, lowered only where it is selected.

`a > b` is `lt(b, a)` and `a >= b` is `le(b, a)`. Where `a` does
something, it is bound to a local first, so that it is still done before
`b`: either may trap, as a cast does, and a loop may never end.

## Programs

A program is a module that no table types
([slice 11a](../todo/slices.md)): the runtime gives the plain stage of
L1, lowered from its text, as `l1`, and the lowering then lowers every
export, one that the table does not name of `any` alone, its parameters
`p0`, `p1`, and so on.

```js
const l1 = unwrap(lower(l1Whole, l1Runtime(errors))(l1Fast, l1Imports))
const program = unwrap(lower({}, { ...l1Runtime(errors), l1 })(fast, imports))
```

| In a program | The IR |
| --- | --- |
| `a + b`, `a - b`, `a * b`, `a / b` of operands that the IR's operators do not take, a value of `any` or a float and a boolean | `l1.add`, `l1.subtract`, `l1.multiply`, `l1.divide` of them, each float or boolean boxed by `from_f64` or `from_bool` |
| `a % b`, `a >> b`, `a & b` of operands that are not two floats | `l1.remainder`, `l1.shiftRight`, `l1.bitwiseAnd` of them, boxed the same way |
| `a \| b`, `a ^ b`, `a << b`, `a >>> b`, `~x` of operands that are not floats | `l1.bitwiseOr`, `l1.bitwiseXor`, `l1.shiftLeft`, `l1.unsignedShiftRight`, `l1.bitwiseNot` of them, boxed the same way |
| `a ** b` | `l1.exponentiate` of them, boxed the same way; of two floats, `Native.numberPower`, the host's `pow` |
| `Number(x)`, `String(x)` and a template literal's values, in a program, of a value that is not already a float or a string | `l1.number(x)`, `l1.toString(x)` ; refused for a function that the program makes, which has no text yet |
| a call of a function of the module that calls itself, not last, and that the module does not export | a call of `#h0`, `#h1`, …, a function of the IR of `any` alone that no export names |
| `a < b`, `a <= b`, `a > b`, `a >= b` of such operands | `l1.lessThan`, `l1.lessThanOrEqual`, `l1.greaterThan`, `l1.greaterThanOrEqual`, `a` still first |
| `a === b`, `a !== b` | `l1.strictEquals`, and its `not` |
| `-x`, `!x`, `typeof x` | `l1.negate`, `not` of `l1.toBoolean`, `l1.typeOf` |
| `x instanceof Array`, which an array pattern reads its source by, in a program or outside one | `true` of an array alone, `false` of a value that holds no array, and a `match` of the kind of one that may hold an array or another kind; `x` is done first, whatever the answer |
| a condition, of `?:`, `if`, `&&`, `\|\|` and `??`, that is not a `bool` | `l1.toBoolean` of it |
| `o.k`, `o[0]`, of `any`, a float or a boolean | `l1.get` |
| `o?.k` and the steps after it | a `match` of `o`: `undefined` where it is `undefined` or `null`, which short-circuits the whole chain, and the read and the steps of `o.value` else |
| `(o?.k)(x)`, a call of a guarded chain in parentheses | the same `match`, whose arm of `undefined` and `null` is the call of `undefined`: it does the arguments and then throws, as JavaScript does |
| `o.charCodeAt(...)`, `o.at(...)`, `o.every(...)`, `o.filter(...)`, of a receiver of `any`, a float or a boolean | `l1.charCodeAt(o, x)`, `l1.at`, `l1.every`, `l1.filter`, of the receiver and one argument, `undefined` where a string or an array omitted it, extra arguments and spreads evaluated left to right and then dropped past the first for that body; a receiver of any other kind calls `o`'s own member with the arguments as the call passed them; `l1.requireObjectCoercible(o)` first where `o` may be `undefined` or `null` and an argument is no literal, binding or arrow |
| `o.f(...)` of another member function of the [specification](../../../spec/built-ins/member-functions/README.md) (`isAllowedCall`), in a program | `l1.fMethod(o, args)`, L1's body of it (now the array callbacks `map`, `flatMap`, `some`, `find`, `findIndex`, `findLast`, `findLastIndex`, `reduce`, `reduceRight`; the array members `includes`, `indexOf`, `lastIndexOf`, `slice`, `concat`, `join`, `flat`, `with`, `toReversed`, `toSpliced`; and the string reads `includes`, `indexOf`, `lastIndexOf`, `slice`, `concat`, `charAt`, `codePointAt`, `substring`, `startsWith`, `endsWith`), with `args` the array of the arguments as the call passed them, spreads spread and a missing one no `undefined`; it answers JavaScript's for an array or a string and calls `o`'s own member otherwise; `l1.requireObjectCoercible(o)` first where `o` may be `undefined` or `null` and an argument is no literal, binding or arrow; a call of a [listed](./l1/direct/module.f.js) name and count of arguments with no spread is `l1.f(o, a, b)`, the body that takes them one by one, with no array of them; a name with no body in L1 is refused, `the member function f is not in this slice` |
| a call or a value of the helpers `charCodeAt` and `slice`, whose bodies the compiler recognizes | the module's one function value of `l1.charCodeAt` or `l1.sliceMethod`: `charCodeAt` of the receiver and the position, `sliceMethod` of the receiver and exactly `start` and `end` as one array, `undefined` where the call omitted one, as the helper `(s, start, end) => s.slice(start, end)` calls the method |
| `o.m?.(...)` where `m` is an `isAllowedCall` name other than `charCodeAt`, `at`, `every` or `filter` | refused, `the guarded call of m is not in this slice`: `l1.get` reads no prototype, so the call would skip. Any other name, an own record field among them, stays `get` and `call` |
| `o.f(x)` of any other method | `(o.f)(x)`: FunctionalScript has no `this` |
| `f(x)` of a value that may be no function | `l1.call(f, args)`, which throws where JavaScript throws; of a function, `Functions.call` |
| a value that a function answers, arms of two other types, an argument of an untyped export | boxed as `any` |

[`link`](./link/module.f.js) merges the program with the bodies of L1 that it
reaches, itself or through others of L1, under `l1.` names, L1's
constants first, so that the program is one module and one WASM module.
L1 exports nothing there. `+x` of one operand is refused in a program, and
so is an export that is not a function.

### Closures

In a program, a function that is a value, not only called, is a closure
([slice 11b](../todo/slices.md)): an arrow that a function returns, passes
or keeps in an array or an object, a function that it defines and names,
or one of the module that it does not export. A function that is only
called stays inlined.

| In a program | The IR |
| --- | --- |
| a function as a value | `Functions.make_function(code(#fK), frame, n, Any.undefined)`: the code that the lowering lifts of it, an array of its captures that read values of the function around it, each lowered where the function stands and boxed as an array's items are, and its count of parameters |
| the lifted code `#fK` | `fn #fK(#self: any.only(function), #args: any.only(array)) -> any`, both borrowed as L0's code is; `K` is the function's place among the functions of the program's text |
| a capture that reads a value of the function around it | `Functions.frame(#self, k)`, in a local first |
| a parameter | `Containers.item(#args, j)`, `Any.undefined` past the length of `#args`, in a local first |
| a capture of something of the module, or of a capture that stands for one | what it stands for in the module: a function that it inlines or a constant |
| a function that a function defines, read as a value | the value made once where it is defined, in a local, left out where nothing reads it, so that `g === g` holds |
| a function of the module that it does not export, read as a value | the module's constant `#vK` of its value, which `init` makes |

A function value has no text yet: L0's `text` of one answers `undefined`
(the owner chose no text for now). One that calls itself, other than as a
loop, is refused, as an export as a value is: its signature is not the
code of a function value.

### Exports that are values

A host calls an export of a program by its name. An export `k` that is no
function literal, itself or through one `const`, is a value: a constant of
the module, which `init` makes after the module's others, in the order of
the exports, and a function `value.k` of no parameters, which answers it
([`values`](./values/module.f.js)). The program then has no export `k`, so
a host that calls it finds no function, as in JavaScript, and one that
finds `value.k` knows that it reads a value. The value may be a function
that the program computed, `export const f = curry(g)`, which the host
calls as any function value of the program, through `any.host_call`. A
constant that throws throws as the program loads, as Node's import does.

A function with a rest parameter is such a value too, since an export of
the module takes a fixed count of arguments: a host calls the value with
the array of all of them, and the function's code takes its rest from it.
C names the function `fjsx_value_2e_k`. An export that the table types has
to be a function.

### Lazy definitions

Normalized FAST defines a value lazily where only some paths read it, and
more than one place does: a `const` of an `else if` arm after an arm that
leaves, which an early exit and two variables of a loop read. It is
evaluated where it is first read, once. The IR has no such binding, so a
pass over the FAST rewrites each away before the lowering
([`lazies`](./lazies/module.f.js)): the first reading on a path takes a
copy of the initializer, a reading after it reads that value, and an `if`
whose arms differ hands on, as further results, the value and whether the
arm evaluated it, which a reading after the `if` asks. Nothing is
evaluated on a path that does not read it, and an array that the
definition makes is one array. What stands before the first reading in
its expression is evaluated before the copy, defined there where it is
more than a reading, so a value that leaves the function still leaves it.
Only a member that a chain reads before the arguments of its call is read
after a copy that an argument takes, which a program cannot observe: a
failure is one outcome
([principle](../../../spec/principles/failure/README.md)).

The pass leaves a body that it cannot rewrite as it is: one whose loop
evaluates a lazy definition from outside it, one where a step after `?.`
is first to evaluate it, and one whose readings take more copies than a
function may hold. The lowering refuses a function that has such a
definition where it lowers it, so a function that no export reads refuses
nothing.

A function whose tail calls the normalization made rounds of a loop keeps
that where a lazy definition held the call: the copy in the loop's tail
is a `continue`, so a long loop takes no stack.

The arms of an `if` of several results make records of them, and in a
program two such records that no one type holds meet field by field: a
field of two types, a number and a value of `any`, is boxed in both.

### Spread and rest parameters

In a program ([slice 11c](../todo/slices.md)), an array literal, an object
literal or the arguments of a call that hold a spread are built of parts,
each lowered where it stands, in order: an item that stands alone, boxed
as `any`, or a spread, which L1 makes the array or the object to copy.

| In a program | The IR |
| --- | --- |
| `...v` in an array literal or in the arguments of a call | `l1.toIterable(v)`, which throws JavaScript's `TypeError` where `v` is no array or string, and answers a string's code points |
| `...v` in an object literal | `l1.objectSpread(v)`, cast to an object: an object's own properties, an array's items or a string's units under their index keys, nothing from any other value |
| the literal or the arguments | `begin_array` or `begin_object` of the count of the items that stand alone and of each spread's length, then a `push` or `push_property` of each item that stands alone, and each spread: an array's items by one `Containers.push_all`, an object's by a loop `S<depth>.<j>` of `Containers.key` and `Containers.item`, then `seal`; a repeated key keeps its first place and its last value, as `seal` does |
| a call with a spread | the call of a value of slice 11a on that array: `Functions.call` or `l1.call` |
| a rest parameter of a closure | an array, a loop `R`, of the items of `#args` past the other parameters, none where it has no more, in a local after them |
| a rest parameter of a function that a call inlines | an array of the arguments past the others, each boxed as `any`, in a local |

A function's length counts no rest parameter, as in JavaScript. A spread
into a function that a call inlines, a spread of what is no value of
`any`, a float or a boolean, a call with fewer arguments than a function
with a rest parameter takes, and an export with a rest parameter that the
table types, whose signature has none, are refused. Outside a program, a spread is refused as
before, but for a single spread of a known array as the arguments of a
call of a function value.

## The rules of the lowering

Each rule below is one part of the language as the lowering reads it.
Moved here from the doc comment of [module.f.js](./module.f.js), whose
size is capped by the website build (128 KiB a file).

The [module](./module.f.js) itself lowers a value and what a module
defines, its functions, closures and constants. The parts that take that
lowering as an argument are modules of their own:

| Module | What it lowers |
| --- | --- |
| [`inlining`](./inlining/module.f.js) | statements and blocks, and the bodies of functions that a call inlines |
| [`calls`](./calls/module.f.js) | each kind of call: of the L0 view, a native row, a function value, a method, a static, a function of the module |
| [`containers`](./containers/module.f.js) | array and object literals, and records |
| [`builds`](./builds/module.f.js) | `buildArray` and `buildObject` of the L0 view |

- **A module is the exported functions that a table names**, each by its
  export, and a call of another one, or of itself, is a `call` of `self`.
  The lowering reads the module's functions, not its evaluation: nothing
  else of the module is read unless a function that it lowers reads it.
- **A function that the module does not export is inlined at each
  call**, typed by what the call gives, as a function inside a function
  is; its captures are what the module's bindings are. One that calls
  itself, by its name or through others, is refused.
- **Each other definition of the module is a constant**, named for its
  place among them, `#c0` first, whose term reads only the constants
  before it, as `init` evaluates them in their order
  ([L0 design §20](../../../doc/sasha-gil/wasm/l0-design.md#20-a-program-is-one-module-with-an-init-export)).
  Its term is lowered as a function's body is, and reads an import itself
  where the normalization writes the read there. The module keeps the
  constants that the functions read, and a program those whose value
  may throw, themselves or through the constants that they read. A
  constant of a record is refused, since no global holds one, and so is
  a read of a constant before its definition. A definition of
  `Math.abs` or `Math.sqrt` is that operator.
- **FAST has no types, so the table gives them**: each function's
  parameters and result, as a TypeScript signature names and types them.
  A `number` is an `f64`, a `boolean` a `bool`, a `bigint` the range that
  the table gives it, and a value of unknown kind `any`.
- **A program links L1** ([slice 11a](../todo/slices.md)): where the
  runtime gives L1's plain stage, every export is lowered, one that the
  table does not name of `any` alone, and an operator, a member read,
  `?.` and a call of operands that the IR does not take, values of
  `any` among them, is a call of L1's body, each float or boolean boxed
  as `any`. [`link`](./link/module.f.js#link) merges the bodies that the program reaches
  into the module, by their `l1.` names. A function of the module that
  calls itself, not last, and that the module does not export is a
  function of the IR there, `#h0` first, of `any` alone, which no export
  names: its copies, inlined, would never end.
- **An import of the L0 view is L0, and one of L1's native rows is
  `Native`.** The caller names the runtime, the specifiers of the view
  and of the rows, and the module then imports
  [the interfaces of L0](../l0/module.f.js) and
  [of the rows](../native/module.f.js). JavaScript reads a tag and a
  length as numbers, so each is a float here: `kind(v)` is
  `float(Any.kind(v))`, and a tag such as `BOOLEAN` is its float.
  `undefined` and `null` are Any's constants, which the host makes
  ([L0 design §3](../../../doc/sasha-gil/wasm/l0-design.md#3-constants-imported-immutable-globals)).
  `asBoolean`, `asNumber`, `asString`, `asArray`, `asObject` and
  `asFunction` are casts, to `to_bool`, `to_f64` and the value itself, and
  `length(v)` is a `match` of `v`'s kinds, an arm for each module of L0
  that has a `length`, and a trap for the kinds that none takes, or a call
  where one module takes them all. `unit(s, i)` reads the integer that the
  float `i` holds exactly, and traps where it holds none, and so do
  `fromUnit`, `substring` and `item` with their numbers. `find(o, k)` is
  Containers' `find` as a float, `text(f)` and `join(parts, separator)`
  Functions' `text` and Containers' `join`. `same`, `concat` and each
  native row cast each argument to the kinds that they take. `fromUnit`,
  `concat`, `substring`, `join` and `text` answer a string (or
  `undefined`, for `text`) and `item` a value that the caller owns, which
  the [lifetime pass](../lifetime/module.f.js) drops: the lowering writes
  the plain stage. A call of a function value is L0 `call(f, args)` with
  an args array, built by Containers or passed as it is when a single
  spread names a known array. `%` of two floats is the row
  `numberRemainder`. Any other import is refused, and so is a cast of a
  value that never holds its kind, which would always trap.
- **A throw is `Functions.throw`** of its value
  ([L0 design §13](../../../doc/sasha-gil/wasm/l0-design.md#13-errors-a-throw-traps)),
  a term of type `never`, which ends its block as a `return` does, and
  the checker types its value as `any`, so a float, a boolean or a
  bigint literal is boxed. A read of L1's error table,
  `error.k`, is the string literal of its text, which the runtime gives
  from the table's own text, so that the module throws what L1 throws.
- **An object literal of names and values whose fields are not all
  values of `any` is a record**, a product of its keys in their order,
  and `r.k` its field. A record stays in its function: the checker
  refuses one in a signature. One whose every value is of `any`, with the
  runtime, is built by Containers as an object. A spread in an object
  literal is refused outside a program; in one, it is L1's
  `objectSpread` of its value, as `spreadObject` builds it.
- **An array literal is built by Containers**
  ([L0 design §8](../../../doc/sasha-gil/wasm/l0-design.md#8-containers-a-builder-handle-then-seal)):
  its items first, each lowered where it stands as an argument is, then
  `seal` of a `push` of each item, in their order, onto `begin_array` of
  their count. Nothing between `begin_array` and `seal` traps or leaves,
  so the builder, which is linear, is never left behind. An item is a
  value of `any`: a number or a boolean meets it through `from_f64` or
  `from_bool`. An array in a module lowered without the runtime is
  refused, and so is a spread outside a program; in one, a spread in an
  array or in the arguments of a call is L1's `toIterable` of its value,
  and Containers' `push_all` pushes its items, as `spreadArray` builds it
  ([slice 11c](../todo/slices.md#decisions-for-slice-11-2026-11-20)).
  A module lowered over a runtime builds its
  arrays in the IR heap instead, through `Arrays`: `array_begin`, `array_push`,
  `array_append` and `array_seal`, whose builder is the array's own
  owned box, threaded through each push
  ([containers.md](../../../doc/sasha-gil/ir/containers.md), choices 3
  and 7). A program's array of one to four items whose builder is
  written out whole is then one call, `array_of_k` of the items, which
  the [whole pass](./whole/module.f.js) writes in place of the pushes,
  and so is an object of one to four properties whose keys are known,
  differ and are no array index, `object_of_k`. The arrays that the lowering makes itself, a call's arguments
  and a closure's frame, are the IR heap's too where function values
  are, with containers (choice 3; the `functions: false` opt-out went
  in S2 of the post-step-7 plan); L1's stay NaNVM's.
- **`buildArray(n, s, next, at)` of the L0 view is one loop of
  Containers' builder**
  ([L0 design §22](../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
  `begin_array` of `n`, which must hold an index exactly, then each round
  pushes `at` of the state and, before the last item, steps it by
  `next`, and the round after the last seals the builder. The callbacks
  are arrow literals, inlined, so no closure is made. A throw inside one
  is refused, since it would leave the builder behind; a call there that
  fails abandons it, as a trap does. `asArray` is a cast.
- **`buildObject` and object literals of values of `any`**: Containers'
  `begin_object` / `push_property` / `seal`; arrow callbacks of
  `buildObject` inline as `buildArray`'s do; `asObject` is a cast.
  Float records stay products. A `{ ...v }` literal of a program copies
  what `objectSpread` makes. A program builds an object of the IR heap
  through `Arrays`' `object_begin`, `object_push`, `object_append`, which
  takes a spread whole, and `object_seal`, as arrays are built there.
- **A read of an array at a number key is L1's `get` for that case**:
  the item where the key is an index of the array, an integer from `0`
  up to its length, and `undefined` where it is anything else. A member
  or index of sealed `any` of another kind is a call of the module's
  `get` where the signature table names it: `undefined` and `null`
  throw, and an object or a string reads by a string. Without `get` in
  the table, that read is refused.
- **The checker types the terms** that the lowering makes, so that the
  operand's type picks the operator where JavaScript has one for two
  types: `-x` is `neg` of a float and `0n - x` of an integer, `===` of two
  booleans is a `match`, and `Number(x)` is `float` of an integer.
- **A binding is a `let`**, of a local named by how many locals of FAST
  enclose it: `#0` is the first of a function, and the arms of a `match`
  may each have their own. A binding of a local is that local, and a
  `let` whose body is only its local is its value.
- **A `return` is the body's value in the tail of a function**, and a
  `br` to `return` anywhere else.
- **A statement that never completes ends its block**: a block or an `if`
  whose every path ends in a transfer stands where the block's end
  would, and what follows it is never reached.
- **A loop is a `loop`**, labelled by how many loops enclose it, `L0`.
  Its parameters are locals of the types of their first values, a float
  widened to `f64`, in a record too. `continue` is a `br` to it, and
  `break` is its value where it ends the loop's body.
- **A nonrecursive local function is inlined where it is called.**
  In a program a recursive local instead calls through its closure.
  Normalized FAST makes a function of each loop and calls it once. Its
  parameters stand for the arguments, each lowered where it stands: a
  term that does nothing as itself and anything else bound to a local,
  in whose scope the arguments after it are lowered. Its captures stand
  for what they read where the call stands, and the `return` that ends
  its body for its value.
- **A definition that only one function reads comes in a block around
  that function**, where the normalization puts it: a `const` that only a
  loop reads, or an import that only one function of the module reads.
  The block's statements stand where the function is defined.
- **A cast narrows the rest of its block**
  ([definition.md, rule 4](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)).
  Where the first thing that a definition's value does is a cast of a
  local, `asString(a)` say, a `cast` of the local wraps the definition and
  the rest of the block, which read it at the cast's kind: `a.string`.

## What it refuses

Everything else, with the function's name and the reason
([DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)):
an import other than the runtime's, among them a JSON module, a function of
the view other than these thirteen, a cast of a value that never holds its
kind, a callback of `buildArray` that is not an arrow literal of at most
one parameter, a count of it that is not a number, a state of it of an
integer range, in a record too, an item of it that is not a value of
`any`, a `throw` inside one of its callbacks, which would leave the
builder behind, a native row other than `bigintEquals` and
`numberRemainder`, a constant of a record, a read of a constant before its
definition, outside a program, an exported function that the table does not
name, which a lowered function or constant calls, a function as a value but a callback of
`buildArray`, a function that calls itself, a call that gives a function
of the table another number of arguments than it takes or one that is
inlined fewer than its `length`, a loop whose variables
reach the code after it in an array, a loop parameter of an integer range, in a record too, a `break`
that does not end its loop's body, a `return` inside a loop or before the
end of a function that is inlined, an entry of an object that is not a name
and its value, such as a spread, a member read of anything but a name,
an array's at a number, or sealed `any` where the table names `get`, a
member read that goes on to a call, `?.` and `typeof`, all three outside a
program, a `lazy` definition that a loop's body or a step after `?.` is first
to evaluate, or whose readings take more copies than a function may hold,
a string, an array, `null`, `undefined` and
`throw` in a module lowered without the runtime, a read of L1's error
table as a value or at a computed key, another export of its module, an item of an array
that is a number or a boolean, a spread in an array, an object or the
arguments of a call outside a program, a rest parameter of an export that the
table types, a
statement of no result or of several, `%`
of integers, or in a module lowered without the runtime, and every
operator not in the table. The
[checker](../check/module.f.js)
then refuses what the IR does not admit, such as a condition that is not a
`bool`, integers mixed with floats, a division of integers, or a record
that leaves its function.

## Proofs

- [`bind/proof.f.js`](./bind/proof.f.js) holds the binding tables: a
  static's body and length, a helper's length from the EDAG, and the L1
  body each helper names, `sliceMethod` for `slice`.
- [`bound/proof.f.js`](./bound/proof.f.js) holds the lifted code and the
  frame of a helper or a static that a program binds.
- [`proof.f.js`](./proof.f.js) holds the IR of each form, lowered from
  text, the L0 view's, loops, inlined functions, records, `%` and native
  rows among them, and FAST written by hand for the forms that no text
  makes today: a statement of one result, a `return` in an arm, `?:`, a
  loop's body that ends otherwise, and two functions that call each other.
  It holds every refusal too.
- [`program.proof.f.js`](./program.proof.f.js) holds the same for slice
  11a's programs, over a stand-in for L1, with `link` and the originals
  of [`programs.f.js`](./programs.f.js), and for 11b's closures, with the
  originals of [`closures.f.js`](./closures.f.js).
- [`lowered.proof.f.js`](./lowered.proof.f.js) holds the IR goldens and
  refusals of slice 11a's untyped programs, apart from
  `program.proof.f.js` so that each file stays within the website's size
  limit.
- [`lazies/proof.f.js`](./lazies/proof.f.js) holds what the pass over lazy
  definitions makes of each form that reads one, and its refusals; the host
  proof runs the programs of [`lazies.f.js`](./lazies.f.js) against the
  functions themselves.
- [`proof.mjs`](./proof.mjs) is a host proof. It reads
  [`sample.f.js`](./sample.f.js), 26 FunctionalScript functions of floats,
  booleans and `bigint`s, lowers them from their own text with the
  signatures of [`testlib.f.js`](./testlib.f.js), and runs them as WASM
  against the functions themselves, on the edges of their parameters'
  types, and so does [`helpers.f.js`](./helpers.f.js), lowered over the
  runtime: functions that call functions it does not export, records, a
  loop that alone reads a `const`, and
  `%`, with a copy of L1's `numberIndex`, which only L1's `get` calls. It
  lowers L1's `toBoolean`, `stringEquals`, `stringLess`, `strictEquals`
  and `stringIndex` from [L1's own text](../../wasm/runtime/l1/module.f.js)
  too, over the runtime, and runs them against L1's own: `toBoolean` on a
  value of every kind, the string comparisons on pairs of strings, a
  surrogate pair among them, and of other values, `strictEquals` on pairs
  of values of every kind, the same value and equal ones among them, and
  `stringIndex` on spellings of indices and on values of other kinds. The
  IR it makes of each is written out there. It lowers
  [`strings.f.js`](./strings.f.js) too, six functions that make strings
  and read items, a loop that owns its string among them, writes their
  owned stage with the lifetime pass, which is written out there, and runs
  them against the functions themselves, with every cell of the host as it
  found it after each call that answers. It lowers
  [`constants.f.js`](./constants.f.js) too, six functions that read the
  module's constants of floats, of a `bool` and of strings, and answer
  `undefined`, and runs them after `init`, with every cell as `init` left
  it, and [`literals.f.js`](./literals.f.js), five functions that read
  string literals, the empty one, a unit past ASCII and a pair of
  surrogates among them, which the start function makes as the module is
  instantiated, and [`arrays.f.js`](./arrays.f.js), six functions that
  make arrays of values, one of an array that `init` builds among them,
  whose arrays are the functions' own item by item, with no builder left
  open, and [`reads.f.js`](./reads.f.js), four functions that read an
  array at a number key, on the edges of floats, past the end, at a
  fraction and at a NaN among them. L1's `typeOf` runs against L1's own
  on values of every kind. It lowers [`throws.f.js`](./throws.f.js) too,
  over L1's error table, which the lowering reads from the table's text: a
  copy of L1's `bigintPair`, a throw of a literal, a rethrow and two of
  L1's errors one after the other, each of which throws what its original
  throws and leaves every cell as it found it, and L1's `functionText`
  runs against L1's own. And [`builds.f.js`](./builds.f.js), whose
  functions build arrays by the view's `buildArray`, nested builds and a
  state that is a record among them, and two whose callbacks call
  functions that throw, which shows the view's order, an item before the
  next state; L1's `toIterable` runs against L1's own on values of every
  kind and on strings of code points.
  And [`programs.f.js`](./programs.f.js), twenty-one untyped programs of
  slice 11a, lowered with no table and linked with L1, run against
  JavaScript on the values of L1's parity table: where JavaScript throws a
  `TypeError`, each throws L1's value of that error. And
  [`closures.f.js`](./closures.f.js), seventeen programs of slice 11b that
  make closures, returned, kept in an array or an object, called through a
  value or passed to a function of JavaScript, which calls one; each
  function that a call answers agrees with JavaScript's on probes of the
  judge's own. And [`spreads.f.js`](./spreads.f.js), fourteen programs of
  slice 11c that spread arrays, strings and objects into arrays, objects
  and calls and take rest parameters, inlined and lifted. And
  [`intrinsics.f.js`](./intrinsics.f.js), the helpers `charCodeAt` and
  `slice` called and read as values, with D1 off and on, and an own
  member that counts the arguments the helper passed it.
  And [`arity.f.js`](./arity.f.js), missing, exact and extra arguments of
  L1's built-in methods, a missing `slice` end among them, and a throw in
  an extra argument. A number's `at` is not in that module: `tsc` finds no
  `at` on `number`. The host proof lowers `(1.5).at()` and `(1.5).at(0, 9)`
  from text and checks that both throw.
- [`intrinsics.proof.f.js`](./intrinsics.proof.f.js) holds the IR and the
  refusals of those helpers,
  [`optguard.proof.f.js`](./optguard.proof.f.js) the refusal of a guarded
  call of a builtin outside `at`, `charCodeAt`, `every` and `filter`,
  [`optstarts.proof.f.js`](./optstarts.proof.f.js) the refusal of
  `'ab'.startsWith?.('a')`, and
  [`optfield.proof.f.js`](./optfield.proof.f.js) a guarded call of an own
  record field, which still lowers. The arity of an own `slice` and
  `charCodeAt` is in [`intrinsics.proof.f.js`](./intrinsics.proof.f.js).
  [`arity.proof.f.js`](./arity.proof.f.js) holds the originals and the
  lowering of missing, exact and extra method arguments, and the lowering
  of a number's `at` with no argument and with two.
- [`random/`](./random/README.md) is a seeded host proof: a few hundred
  random programs in what the slices lower, each against JavaScript, and
  since 11a untyped programs linked with L1, since 11b closures among
  them, and since 11c spreads and rest parameters. Prefer
  `node --test` for it.
