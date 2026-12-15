## Refuse engine-defined radix digits

**Priority:** P3
**Status:** open

### Problem

`numberMethod` in [`fjs/edag/host/method`](../module.f.js) answers a
number's `toString` with a radix by calling the host's own
`toString(radix)`. For two kinds of number the host's digits are not the
language's
([native limits](../../../../../spec/built-ins/member-functions/README.md)):

- **A fraction in a radix other than ten.** ECMAScript leaves its digits to
  the engine, so the language refuses the call. The evaluator answers the
  engine's digits.
- **An integer above `2 ** 53` in a radix that is no power of two.** The
  language's digits are exact. V8's can lose digits, and the evaluator
  answers V8's.

The evaluator's answer is what the compiler folds a constant call to, so one
expression has two answers, chosen by whether the compiler could fold it.
At `12411d92`, in the Rust the compiler on Node writes:

| Call | Folded at compile time | Called at run time |
| --- | --- | --- |
| `(1.5).toString(2)` | `"1.1"` | `RangeError` |
| `(1e21).toString(36)` | `"5v1j4f4ds7c000"` | `"5v1j4f4ds79m9s"` |
| `(2 ** 60).toString(3)` | ends `…12210000` | ends `…12212101` |

The run-time column is the same call on a receiver that arrives as an
argument, which no compiler folds.

The compiler compiled to Rust runs the same evaluator over NaNVM's
`toString`, which adds two differences:

- It folds the exact digits, so the two compilers write different output for
  one source.
- NaNVM's refusal of the fraction is a throw, and the evaluator has no
  result for a throw. On a module holding `(1.5).toString(2)` the compiler
  ends with
  `fjsrs: uncaught "RangeError: a fraction's digits in a radix other than 10 are not supported"`,
  naming no file and no position.

A radix out of range is already a failure in `numberMethod`,
`error(undefined)`, and a failed fold leaves the call in the output for the
executor to answer. The fraction is the same kind of case answered with a
value instead, which is the silence
[DESIGN.md §10](../../../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)
rules out.

### Proposal

`numberMethod` answers a failure wherever the host's digits are not the
language's, before it calls the host: a fraction with a radix other than
ten, and an integer whose digits the host can lose. The call then stays in
the output, and each executor answers it at run time as it does today for a
receiver the compiler cannot fold. The compiler compiled to Rust no longer
reaches the throwing call.

Open: the evaluator could compute a large integer's exact digits instead of
failing. That folds the call, and it writes the exact digits into JavaScript
output too, where the unfolded call answers the engine's.

### Tasks

- [ ] Decide the large-integer answer: leave the call unfolded, or fold the
      exact digits.
- [ ] `numberMethod` refuses a fraction with a radix other than ten.
- [ ] Proof cases for both in `fjs/edag/host/method`.
- [ ] Confirm the compiler compiled to Rust compiles a module holding
      `(1.5).toString(2)`.

### Related

- [Radix digits in NaNVM](../../../../../nanvm/lib/src/vm/string/README.md)
  — the fraction's refusal and the exact digits of a large integer, with the
  `1e21` example.
- [Member functions](../../../../../nanvm/lib/todo/member-functions.md) —
  where the refusal was decided.
- [Host string-allocation failures](./string-allocation-failures.md) —
  another host call whose exception escapes the evaluator.
