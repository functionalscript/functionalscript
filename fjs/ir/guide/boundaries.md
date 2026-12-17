# Crossing a host boundary

Suppose a compiled function returns a string to JavaScript. Inside
the program the string may be stored in linear memory. JavaScript
expects a string it can use. Returning the address of the storage
is not enough: the receiver needs to understand the representation,
and the storage must remain valid for as long as it is needed.

A host is the environment that instantiates a compiled module and
provides services it cannot supply itself. For WebAssembly these can
include memory, imported functions and access to external values.
A host need not implement the source language's whole runtime.

## Agree on more than machine types

An application binary interface (ABI) describes how separately
compiled code and its environment exchange machine values. An
`i64` argument alone does not say whether its bits describe an
integer, a resource handle or an encoded string.

The interface must also establish what the receiver may do with
the value. The [resource contracts](./values.md) distinguish a
borrow from a transfer of ownership. At a host boundary the
implementation on the other side must honor that distinction;
the IR checker cannot inspect arbitrary host code.

Consider three possible contracts:

| Boundary operation | Obligation |
| --- | --- |
| Read a borrowed value | Keep its storage valid during the read; do not retain the borrow beyond its lifetime. |
| Transfer an owner | Establish which side is responsible for releasing it. |
| Convert a value to another representation | Account for both the source and the converted result, including failure during conversion. |

These are examples of obligations, not a proposed new host API.
The representation may be shared, or the boundary may need a
conversion. A conversion need not imply a transfer of the original
owner.

## Follow a string out of a program

The FunctionalScript [function proofs](../from_fast/link/functions.proof.mjs)
provide a concrete example. In `programs`, the export `escape` returns
an array that holds a function, whose frame holds a long IR string.
Nothing is copied on the way out: the result stays a value of the
IR, and the counting host reads it through readers that the program
exports (the kind of a value, a string's units in the memory, an
array's items one by one). The host borrows what it read until it
gives the result back, and keeps a function past that with a root.

A string a host passes in goes the other way: the host copies it
into the IR heap at the entry, and the program owns that copy. Both
directions need correct text, but their ownership obligations differ.

Until S2 of the post-step-7 plan, wrappers copied each value that
crossed into NaNVM's own form. That was one implementation of a
boundary, not a requirement that every Code IR application copy
values at every call. See [runtime linking](./linking.md) for the
passes that link a program for its host.

## A call can return to the program before it finishes

A host function can invoke a function exported by the program.
The original call has not finished while this callback runs.
This is called re-entry.

For example, a host operation might borrow a string from an outer
call and invoke an inner function before finishing its read.
The outer call's live values must remain valid during the inner
call. If a callback can be retained for later use, its captured
values need a lifetime that extends beyond the original call.

These are separate obligations. Supporting a synchronous callback
does not by itself establish support for arbitrary retained
callbacks. A concrete host contract must say what can be retained,
who owns it and how it is released.

The current FunctionalScript [host interface](../l0/host/types.ts)
describes its call and function-creation operations. The
[functions design](../../../doc/sasha-gil/ir/functions.md) discusses
the boundary's implementation and evolution.

## A failed call may leave unfinished work

For normally returning paths, the owned checker statically verifies
that the IR accounts for its owners. A trap can interrupt execution before
the remaining release operations run. Recovering storage then
requires runtime knowledge, not just the types of the interrupted
function.

A language-level throw carries a value. A misuse or an engine
trap need not carry such a value. The current host contract
provides operations to distinguish a pending language throw,
retrieve its value and recover abandoned resources. Retrieval
and recovery have their own ownership obligations.

The current FunctionalScript paged-heap recovery path uses a
recount from roots. A root records a value that remains reachable
independently of the interrupted computation. Recounting must
preserve live values, including those belonging to an outer call;
it cannot treat an inner failure as permission to discard every
active owner.

The [heap design](../../../doc/sasha-gil/ir/h4.md) describes this
policy. It is a runtime choice, not a general recovery algorithm
prescribed by Code IR for every kind of resource.

## Check that a surviving value really survives

Read `constantSurvivesRecount` in the
[root host proof](../from_fast/link/roots.proof.mjs). The program
constructs a long string constant at initialization. The test
reads it, releases the returned host value, invokes a failing
export, retrieves and drops the thrown value, and recovers.
It then reads the constant again.

The second read is essential: it checks that recovery has not
discarded storage that the program still needs. The proof does
not establish every nested-call or callback-lifetime property.
Those require their own witnesses, just as correct output alone
does not establish the absence of leaks.

## Separate the boundary from its implementation

Removing a dependency on one runtime does not remove the need
for a host contract. A program may still need external services,
representation conversion, ownership handoff and recovery.
Which mechanisms implement those obligations depends on the
application and its runtime choices.

The [proof chapter](./proofs.md) explains how to distinguish
declared imports from observed calls. The
[no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md) tracks
the current FunctionalScript migration; it is not a specification
of host contracts for every Code IR application.

[Back to the guide](./README.md)
