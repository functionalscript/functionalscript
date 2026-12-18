## Development notes

**Status:** implemented; the [language-design approval record](../../todo/2335-optional-chaining.md#authorization-and-approval) is still open

### Demo

The compiler demo offers the programs `optionalChaining` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — optional property reads and calls on
an object, and on `null` — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `0` and `1`, as JavaScript and
as WebAssembly, and shows what each call returned or threw.

### Links

- The chains are described in [`fjs/edag`](../../../fjs/edag/README.md).
- A `?.` before a decimal digit is tracked in [`?.` before a digit](../../../fjs/js/tokenizer/todo/optional-chain-before-digit.md).

### Approval

The behavior was added to the compiler and specification in [#2660](https://github.com/functionalscript/functionalscript/pull/2660). Its required explicit language-design approval is not recorded; the [approval-process follow-up](../../todo/2335-optional-chaining.md#authorization-and-approval) remains open.

### What Is Refused

Each of these is valid JavaScript, refused here by design.

- A key is judged as an access's is ([built-in names](../built-in-names/README.md)):
  `a?.at` is refused, a prototype name as a read, and `a?.push(1)` is refused at
  its key, a member function a module may not call.
- A `?.` directly before a decimal digit is the token `?.` here, as the
  tokenizer reads it: `a?.5:1` is refused at the `5`. It will be the conditional
  it is in JavaScript when `.5` is a number.
