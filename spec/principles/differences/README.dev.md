## Development notes

**Status:** normative where a row repeats the page it links to. The rows listed
under *Awaiting the Language Designer* are proposals.

### Where the Rows Come From

The page is an index. A rule lives on the page that a row links to, and a
change to a rule is made there first.

Every row has a program that was run on the source, on the outputs and on the
IR, in the working note
[where FunctionalScript differs from JavaScript](../../../doc/sasha-gil/compatibility/README.md)
and its [witnesses](../../../doc/sasha-gil/compatibility/witnesses.md). The note
also lists what was compared and found equal, and what was not run: the Rust
VM, the C backend, Deno and browsers.

The examples of this page were run again on `c198b96` with Node 22.24.0.

### Awaiting the Language Designer

These rows state what `main` does. The language designer has not confirmed them
as rules:

- **One output on every engine.** The compiler's own power
  ([`pow`](../../../fjs/types/number/pow/module.f.js)) and its exact radix
  digits. No other page says yet that `**` is approximate.
- **The closed lists.** Global names
  ([2365](../../todo/2365-global-names.md)) and the refused property names
  ([built-in names](../../property-access/built-in-names/README.dev.md)) do not
  grow in 1.x.
- **Function text on the IR.** The page states the rule of the compiler and of
  Rust. A rule for all VMs is open
  ([function text on a CAVM](../../todo/cavm-function-to-string.md)).

The scope of the 1.0 promise that refers to this page is
[what 1.0 covers](../../../doc/plan/1.0-scope.md).

### What Is Refused

The valid JavaScript that the compiler refuses is in
[refused constructs](../../todo/refused-constructs.md), each row marked as by
design, planned or open. A refusal never changes a result, so the page names
the subset in one row and does not repeat the register.

### Links

- [Compatibility tracker](../../../todo/fjs-javascript-compatibility.md): known
  violations of the compatibility rule.
- [`toSorted` with an inconsistent comparator](../../../fjs/js/prototype/todo/to-sorted-inconsistent-comparator.md):
  whether to keep the rule.

The compiler demo has no programs for this page.
