# Supported Value Types

FunctionalScript supports primitive values, arrays, objects and functions. These
values can be produced by expressions and referenced through
[bindings](../bindings/README.md).

|Value|Example|Representable in JSON|
|-----|-------|:-------------------:|
|`null`|`null`|✅|
|boolean|`true`, `false`|✅|
|number (finite)|`-42.5`, `3e2`|✅|
|number (non-finite)|`NaN`, `Infinity`, `-Infinity`|❌|
|string|`"hello"`|✅|
|array|`[1, "a"]`|✅|
|object|`{ "a": 1 }`|✅|
|`bigint`|`34n`, `-34n`|❌|
|`undefined`|`undefined`|❌|
|function|`(x) => x + 1`|❌|

An array or an object is representable in JSON only when every value it holds
is: `[1, NaN]` is not.

The ❌ rows are what a module has and a JSON document does not, and what a
`.json` output cannot carry ([output](../command-line/output/README.md)).

## References and Shared Values

A reference is a name in scope, such as an `import`, a `const` or a function
parameter, and denotes the value that name holds
([shared values](../bindings/constants/README.md), [functions](../functions/README.md)).
It is not a kind of value of its own: what makes it worth writing is that two
references can denote the *same* value.

A `.json` output writes the value each reference denotes. What JSON cannot carry
is the sharing: an array or an object reached through more than one reference is
written once for each, as `JSON.stringify` writes it:

```js
const a = [1];
export default { p: a, q: a };
```

The JSON output has two copies:

```json
{"p":[1],"q":[1]}
```

The DataJS output keeps one:

```js
const $0=[1];export default {"p":$0,"q":$0};
```

## Pages

- [Numbers](./numbers/README.md)
- [Bigints](./bigints/README.md)
- [Strings](./strings/README.md)
- [Template Literals](./template-literals/README.md)
- [Arrays](./arrays/README.md)
- [Objects](./objects/README.md)

## Examples

```js
export default (...a) => [a[0], "s", true, null, [a[0]], -a[0], typeof 1n];
```

Called with `1` it returns `[1, "s", true, null, [1], -1, "bigint"]`; called with `2`, `[2, "s", true, null, [2], -2, "bigint"]`.

## Reference

- ECMA-262: [ECMAScript language types](https://tc39.es/ecma262/#sec-ecmascript-language-types)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Data_structures>
