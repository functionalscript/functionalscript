# Reading a module

The [byte example](./README.md) uses three fields in a module.
Here is the constructor form using [fn and u](../module.f.js).

```js
const byte = u(8)
const identity = {
    imports: [],
    functions: [['id', fn([['x', byte]], byte, x => x)]],
    exports: ['id'],
}
```

The three required fields describe dependencies, definitions and visibility.
Look next at the pair inside `functions`. Its first
element supplies the name. Its second has `params`, `result` and `body`.
Removing `id` from the export list leaves the definition available for
internal calls. Larger modules can add `defines` for types they provide
and `constants` for named values with initializer terms.

## Read names in context

- `get('x')` reads a local. Here the parameter introduces it. A `let`
  introduces its name in the body after the initializer. Match arms and
  loop parameters also introduce locals.
- `['call', 'self', 'id', args]` names a function in this module. For
  an imported call, look up the module in `imports` and then the function
  in its interface. A `constant` also carries a module and a name.
- A `br` names a control destination. Look for an enclosing block or
  loop, or the function's `return` destination.

## Read types from the outside in

[Type](../types.ts) is a union of eight tuple shapes. The first element
selects the meaning of the remaining elements.

- `int` gives inclusive bigint bounds. Both `u(8)` and `int(0n, 0xffn)`
  produce the same tuple. `f64` admits IEEE doubles. `f64c` restricts
  NaN to the canonical bit pattern `0x7ff8_0000_0000_0000`.
- A `product` holds all its ordered fields. A `sum` holds one named
  variant and its payload. The empty product has one value, unit.
  The empty sum has none, so it describes a term that cannot return
  normally. Boolean is a sum with two unit payloads.
- `sealed` names an interface and type. Its last element is either
  `null` for all variants or a list of possibilities. Knowing that an
  unknown value is a string can narrow this list without exposing layout.
- `code` describes a top-level function pointer. Its parameters pair
  each mode with a type. In a function declaration parameters instead
  start with a local name and type, with a trailing `'own'` for transfer.
  Omitting that mode declares a borrow.

- `brand` names a closed provenance type: `CodeUnit`, `Unit7` or `Id6`.
  Each has an integer width, but an integer in that range is not enough
  to introduce the brand. The checker admits dedicated introductions
  on literals or in marked extractors. A brand can open to its integer
  range; the reverse `as` is refused. WASM erases the distinction.
  See [refinement](./refinement.md) and [the checker](./checker.md).

## Find a term by its job

The [Term union](../types.ts) lists the stored tags. Constructor names
can differ. For example, `if_` builds a `match`.

- Obtain or bind a value with `lit`, `get`, `constant` or `let`.
- Compute with `op`. Its second element selects an operation from
  `OpName`. Some operations also specify a target type.
- Invoke a named function with `call`. Take a function address with
  `code` and invoke a computed address with `call_ref`.
- Construct and project products with `make` and `field`. Inject and
  inspect alternatives with `variant` and `match`.
- Direct control with `block`, `loop` and `br`. A `trap` records why
  execution cannot continue.

## Compare the two trees

Before checking, the body of `id` is `['get', 'x']`. After checking it
is `[byte, ['get', 'x']]`. Follow the same pairing recursively into the
children of a compound term. A checked match arm records both the variants
it covers and the selection as written, so a default arm remains recognizable.
A checked function also carries `fails`. For this read alone it is false.
The [checker proofs](../check/proof.f.js) inspect these structures directly.
