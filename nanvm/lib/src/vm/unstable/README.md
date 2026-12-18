# Unstable helpers

Functions that shorten generated code. They are not part of the crate's API:
nothing here is stable, and any of them may change, move, or disappear in
any release.

`fjs compile <input> <output>.rs` prints a FunctionalScript module as Rust
that depends on this crate and nothing else, and the operator corpus in
`tests/test/gen.corpus/` is printed by the same printer, so what both would
otherwise repeat is defined here, once, rather than copied into every
generated file. The module is also how the crate learns what writing code
against the VM API actually needs: a helper that keeps earning its calls is
a candidate for the `vm` API proper; one that does not is dropped.

Anyone — a person or an agent — adding to the printers is encouraged to add
a helper here and print a call to it, rather than printing the same
expression again. Each is a plain function on purpose: `Any` stays simple,
and a generated module needs no sugar.

Literal helpers return the `Any` that generated code uses. Modules and
corpus scopes load string and bigint literals from statics. The equality
helpers `strict_eq` and `strict_ne` use Rust's `PartialEq` on two borrowed
operands and convert its `bool` to an `Any`. A condition needs no `Any`, so
generated code writes `Any::eq(&a, &b)` or `Any::ne(&a, &b)` there.

For an array spread, `[a, ...b]` becomes
`spread_array([value_item(a), spread_item(b)])`. `spread_item` takes the
iterator immediately. A non-iterable operand raises a VM panic before the
next item runs. Arrays and strings are the only iterables, and stepping
their iterators cannot throw or run represented code. `spread_array` checks
the length and reserves storage after evaluating the items. `spread_call`
uses the same builder before calling a function.

For an object spread, `{k: v, ...o}` becomes
`spread_object([property_item(k, v), spread_entries(o)])`. A computed
property uses `property_item((key).to_string(), value)`. The VM converts the
key before evaluating the value, so a throw during conversion skips the
value entirely.

`module_part` runs one part of a module initializer. A program's
module-level locals all live to the end of the initializer, and an
initializer of thousands of them in one function costs the Rust compiler
most of the build. The compiler compiled by itself has 5,281 of them: its
release build took 25 min 14 s with them in one function and 2 min 48 s
with them in 84 parts of at most 64, on the same four-core machine. The
printer hands each part to `module_part` as a closure, which returns the
locals that later parts read. `module_part` is never inlined, so each part
is optimized as a function of its own. The initializer runs once, and the
program runs as fast either way: compiling the tokenizer took 160 s and
140 s with one function, and 146 s twice with parts.

`ref_map` is the reference map of `fjs/types/ref_map`
([reference map](../../../../../spec/built-ins/reference-map/README.md)): a new empty map, a
function, which a compiled module spells where it establishes the map. A map
keeps its entries in its frame, in a trie over each key's address, so a call
takes a number of steps bounded by the address's width where the runtime's
map searches a list. The address is the VM's, `IComplex::address`, and never
reaches a program.
