## Static string and bigint literals in generic output

**Priority:** P2
**Status:** wip

### Problem

A `.native.rs` module holds each string and bigint literal as a named
static, `LITERAL_n`, and loads it with `String::from_static` or
`BigInt::from_pooled_static`. A plain `.rs` module, the one generic over its
VM, writes the same literal as a call: `string_any("…")`, `string_key("…")`,
`bigint_any(…)`. Each call builds the value again: `string_any` encodes its
UTF-8 text into a new UTF-16 container every time the expression is
evaluated.

Measured at `842140a`: the whole compiler, `fjs/module.f.js`, written as a
plain `.rs` module and run on the reference VM to compile itself, spent 19%
of its samples under `string_any` and `string_key`. The module held about
27 thousand calls of the first and 11 thousand of the second.

Nothing in the descriptors asks for one VM. `StaticString`, `StaticBigInt`
and `PooledBigInt` hold `u16` and `u64` data and name no `A`, so a `static`
inside a generic function can hold them. What does name the VM is
`StaticArray<A>`, `StaticObject<A>` and `StaticFunction<A>`, and a `static`
cannot use a generic parameter: those are why the native form exists
([static constants](../../../../nanvm/lib/todo/static-constants.md)).
Strings and bigints sit behind the same switch only because they were built
as its first step.

### Proposal

- `stringKey`, `stringAny` and the bigint case of `primitiveExpr` in
  [`module.f.js`](../module.f.js) load a `LITERAL_n` in both forms.
  `namesOf` collects the literals of a generic module too, but only the ones
  its spelling loads: a function's source text and a static's name stay
  `&str` arguments there.
- The loaders move to where a generic module can reach them.
  `load_string`, `load_bigint` and `load_pooled_bigint` are `IStaticVm`'s
  today, and a plain `.rs` module is bound by `IVm` or `IStaticFunction`.
  They move to `IVm`, with defaults that copy the static into a container of
  the VM's own, "right and gains nothing" in the words of the static
  constants design; the naive VM keeps its own, which keep the reference.
  `IStaticVm` keeps the three that name the VM.

  The alternative, binding a generic module by `IStaticVm`, changes the
  bound of every generated module and of everything generic that calls one,
  `exports` first, for a capability no string needs.

### Tasks

- [ ] Move the string and bigint loaders to `IVm`.
- [ ] Write string and bigint literals of a generic module as statics.

### Related

- [static constants](../../../../nanvm/lib/todo/static-constants.md) — the
  design the native statics came from.
- [whole compiler](../../../../nanvm/fjsrs/todo/whole-compiler.md) — the
  program the measurement is of.
