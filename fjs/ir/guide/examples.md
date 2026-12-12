# Two functions from source to result

Open the [host proof](../from_fast/proof.mjs) beside the source. It
checks the printed IR and also runs the emitted module against the
original functions. The printed forms below are excerpts. The input
values illustrate how to read them.

## Negate a double

In [sample.f.js](../from_fast/sample.f.js), `negate` is `x => -x`.
The [signature table](../from_fast/testlib.f.js) specifies one `f64`
parameter and an `f64` result. Look for `print(lowered())` in the proof.

```text
fn negate(x: f64) -> f64 =
    neg(x)
```

Read from the leaf up. The parameter read is `['get', 'x']`. The
operation takes that one term as its operand. Checking gives the read
and the negation type `f64`. No managed value needs to survive the
operation, so the proof passes this module directly to `run`.

For `3.5`, the WASM function receives a double and returns `-3.5`.
Zero exposes a useful distinction. Negating positive zero gives negative
zero. Replacing negation with subtraction from positive zero would give
positive zero for that input. In JavaScript, `Object.is(result, -0)`
distinguishes the answers.

## Construct a string from two units

In [strings.f.js](../from_fast/strings.f.js), `pair` computes
`concat(fromUnit(a), fromUnit(b))`. Find `fn pair(a: f64, b: f64)`
in the proof. The similarly named array helper takes different inputs.

For `pair(0x61, 0x62)`, both numbers can be represented exactly as
unsigned 16-bit integers. Here is the first conversion in the printed
owned body.

```text
let a.unit = trunc_sat(u(16), a)
if eq(float(a.unit), a) then String.from_unit(a.unit) else trap('inexact')
```

The candidate is 97. Converting it back gives the original double, so
the first call produces the string `"a"`. The second conversion produces
`"b"`. The bindings `#0` and `#1` own those temporary strings. The
[ownership pass](./semantics.md) has made their last uses explicit.
Read the following excerpt inside the binding of `$2`.

```text
let $0 = String.concat(#0, #1)
let $1 = Any.drop(#1)
$0
```

Concatenation borrows both inputs and produces a new owned result.
The inner expression releases the second temporary and yields `$0`.
The outer expression binds that result to `$2`, releases `#0` and
returns `$2`. The [host runner](../wasm/testlib.mjs) reads `"ab"`
through the result handle and drops it. A correct string with an extra
live temporary would still fail the host's accounting check.

### Change only the first input

Try tracing `pair(0.5, 0x62)`, also in the proof's input set. The
candidate unit is zero. Converting it back yields 0, which differs
from 0.5. Execution reaches `trap('inexact')` before creating the
first string. The program passed checking because the conversion has
an explicit failure path. The runtime input determines whether it runs.

For a contrasting failure during checking, see the integer conversion
in [From normalized FAST to WASM](./compilation.md). There the type
alone rules out a guarantee of exact conversion.

[Return to the guide](./README.md)
