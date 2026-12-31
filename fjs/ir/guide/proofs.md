# What checking and proofs establish

Suppose a compiler produces a function that adds two bytes. The
checker accepts its types, the emitter produces WebAssembly, and
the result is correct for a particular pair of inputs. These are
three different claims. Each needs different evidence.

## Static checking

The [checker](./checker.md) establishes properties of a module
without running its functions. For example, the sum of two unsigned
bytes fits the range 0 through 510. Declaring a byte as the result
without narrowing the sum is not justified by those operand types.

The owned checker additionally checks transfers and borrow lifetimes.
It checks the paths represented in the module, not just the paths
taken by a test. The [owned proofs](../check/owned/proof.f.js) include
a rejected use of an owner after it has been consumed.

These checks are conditional on the contracts of imported operations
and the correctness of the checker itself. They do not establish
that a frontend preserves its source language's semantics, that a
function terminates, or that a runtime hook implements its promised
resource operation correctly.
The [list of what is trusted](../../../doc/sasha-gil/ir/trusted.md)
names each such condition and the evidence for it.

## Inspect the transformation

A proof in this repository is usually an executable assertion.
A structural proof can inspect a transformation without executing
the generated program. For example, the `integers` case in the
[emitter proofs](../wasm/proof.f.js) checks that adding two bytes
produces:

```text
local.get 0, local.get 1, i32.add
```

A wider result can require extending the operands before adding.
Such assertions detect a change in instruction selection even if
a small sample of execution results would not reveal it.

The [lifetime proofs](../lifetime/proof.f.js) similarly inspect
the inserted copies and releases. The owned checker then provides
a separate check of the rewritten module.

## Execute the result

A structurally plausible module may still be wrong. The
[WASM host proofs](../wasm/proof.mjs) validate and execute emitted
modules. They compare results with expectations or reference
computations. A reference computation (sometimes called a twin)
describes the intended behavior independently of the emitted code.

Resource accounting needs another observation. A function that
returns the correct string may have leaked an intermediate value.
The [lifetime host proofs](../lifetime/proof.mjs) use a counting host
to inspect remaining owners as well as comparing results. They
include an example of a leak when the lifetime pass is bypassed.

The repository calls these executable checks proofs; they are not
machine-checked theorems about all possible programs or inputs.
Its [proof coverage policy](../../AGENTS.md#12-proof-coverage-is-mandatory)
requires coverage of authored FunctionalScript code. Exercising
every branch of an implementation is valuable, but does not mean
that every combination of inputs has been tested.

## Measure a runtime dependency

The [import-budget proof](../benchmark/proof.mjs) illustrates a
different kind of execution check. It records the names of selected
host functions called during initialization and execution of
particular benchmark programs. It compares the observed set with
the expected set, rejecting both unexpected calls and entries that
are no longer needed by those runs.

An empty observed set is not the same as an empty import section.
An uncalled import can still be required at instantiation. Other
inputs may take other paths, and the measured interval matters:
the current proof excludes host admission from its recorded sets
and does not instrument every host service. Inspect the harness
before interpreting a budget as an end-to-end dependency claim.

This distinction matters when replacing a host-backed runtime
operation with an IR implementation. Matching results establishes
behavior on the tested inputs; a shrinking budget establishes
reduced use of the measured host functions. Neither alone
establishes that a module can be instantiated without that host.

## Where to look next

When investigating a change, choose the evidence that matches the
claim: checker acceptance or rejection, transformed structure,
execution results, resource accounting, or dependency observations.
These checks complement one another rather than replace one another.

[Back to the guide](./README.md)
