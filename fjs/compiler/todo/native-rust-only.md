## One Rust form

**Priority:** P2
**Status:** wip

### Problem

The Rust writer prints a module in two forms, chosen by a `native` flag
that runs through `fjs/rust/serializer`, `fjs/compiler/rust` and
`fjs/compiler/rust/runtime`:

- the generic form, `pub fn module<A: IVm>()`, which builds every array,
  object and function by calls;
- the native form, `pub fn module()` over a VM the including module names
  `A`, where a literal array, object or function is a static descriptor.

`fjs compile` picks the native form by the output name ending in
`.native.rs`. Every construct is spelled twice, every change to the writer
is made and proved twice, and a consumer has to know which form it wants.

The native form does not need the generic one beside it. Its source is not
tied to a VM: the includer chooses, `use nanvm_lib::naive::Naive as A;`,
and a program wanted on two VMs is included once under each. It already
compiles the demo samples, `nanvm/fjsrs` and the compiler itself.

A prototype at `1ff3bd1` printed the harness fixtures, their expectations
and the operator corpus in the native form. The writer refused none of
them, and every Rust test of the workspace passed, after one correction to
the writer (the first task below). The generated text grew by a sixth to a
fifth: `nanvm/harness/gen.fixtures` from 1,207,337 to 1,419,827 bytes,
`gen.expected` from 1,291,462 to 1,531,797, `gen.corpus` from 533,796 to
617,697. Build time and run speed were not measured.

### Proposal

The native form becomes the only one, a consumer at a time, and the flag
is deleted last.

A generated file is included under the VM it runs on:

```rust
pub mod name {
    use nanvm_lib::naive::Naive as A;
    include!("name.rs");
}
```

What is given up: one compiled function generic over several VMs in one
binary. `Naive` is the only VM a generated program runs on today.

This decides the question
[static constants](../../../nanvm/lib/todo/static-constants.md) left open
under **Functions**, which of three ways a static reaches a function's
code: it is "one VM for the generated code", the VM being the one the
includer names.

A value built outside a scope stays built by calls: an expected value of
the operator corpus has no scope to declare a static in, and an array or
object that is not constant is built at run time in either form.

Decided by the owner: the generated files are renamed to `.rs` in the last
step, and `fjs compile` stops reading a `.native.rs` suffix, which then
means nothing.

Open, for the owner:

- Whether the operator corpus keeps a way to run on a second VM. It would
  be a second inclusion of each file; nothing needs it today.
  [A should-panic set](../../nanvm/todo/should-panic-per-vm.md) plans the
  same shape for its own reason, the corpus generated once per VM, and
  waits on a second VM too.

### Tasks

Each a pull request, in this order:

- [x] The writer parenthesizes an inline static block that is the left
      operand of an operator or the receiver of a method: `{ static VALUE:
      …; … } + x` is no expression at the head of a statement.
- [x] The harness fixtures and their expectations in the native form.
- [x] The operator corpus in the native form.
- [x] The remaining generic outputs: `nanvm/harness/gen.fast`,
      `gen.values`, and the whole runtime the library's tests read. The
      files keep their `.rs` names, which the last step gives every other.
      Two things the generic form had let pass:
      - `immutable_joins` converted each graph function apart, so two
        blocks of one tree declared a binding of the same number. The
        native form keeps a module's statics by binding and wrote one
        function for both. The fixture now converts them together, under
        one `graph` member.
      - `gen.values/captures.rs` is all constants, so a second
        construction of the module answers the same values where the
        generic form built fresh ones; its test says so.
- [x] `fjs compile` writes the native form for every `.rs` output, and the
      flag is deleted with the `<A: bound>` function it chose. What stays
      is not a second form of a module: a value or a binding printed
      outside a scope, as the corpus prints an expected value, has nowhere
      to declare a static and still builds by call.
- [ ] Every generated `*.native.rs` is renamed to `*.rs`, and `fjs
      compile` stops reading the suffix.

### Related

- [static constants](../../../nanvm/lib/todo/static-constants.md) — the
  descriptors the native form declares.
- [a should-panic set](../../nanvm/todo/should-panic-per-vm.md) — the
  corpus once per VM, the second open question above.
