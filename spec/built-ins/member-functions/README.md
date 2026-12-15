# Built-in Member Functions

The represented EDAG interpreters and the Rust VM implement the admitted
member functions.

| Receiver | Admitted methods |
| --- | --- |
| Array | `at`, `concat`, `every`, `filter`, `find`, `findIndex`, `findLast`, `findLastIndex`, `flat`, `flatMap`, `includes`, `indexOf`, `join`, `lastIndexOf`, `map`, `reduce`, `reduceRight`, `slice`, `some`, `toReversed`, `toSorted`, `toSpliced`, `with` |
| String | `at`, `charAt`, `charCodeAt`, `codePointAt`, `concat`, `endsWith`, `includes`, `indexOf`, `isWellFormed`, `lastIndexOf`, `padEnd`, `padStart`, `repeat`, `replace`, `replaceAll`, `slice`, `split`, `startsWith`, `substring`, `toLowerCase`, `toUpperCase`, `toWellFormed`, `trim`, `trimEnd`, `trimStart` |
| Number | `toExponential`, `toFixed`, `toPrecision` |
| Object, Array, String, Number, Boolean, BigInt, Function | `toString` |

Methods follow JavaScript's argument, callback and coercion rules. Array
callbacks can be closures, missing arguments differ from explicitly passed
`undefined` where the method specifies that distinction, and string positions
count UTF-16 code units. Mutation methods, iterator-producing methods,
locale-sensitive operations, regular-expression methods and namespace APIs
such as `Array.isArray` remain outside this set.

A member function no body can define — `slice` on a string, the substring
read, and `charCodeAt`, the code-unit read — is an **intrinsic**: every executor binds it natively, and a module
may call it as a function through a helper whose body is the one member
call, `(s, a, b) => s.slice(a, b)`, which the compiler recognizes whole as
it recognizes `entry` ([entries](../../property-access/entries/README.md)), under any
names. The call means exactly what the member call means with no runtime:
the receiver's own property, else the native, else the `TypeError`.

Native execution has these limits:

- Number and bigint `toString` accept radices 2–36. Bigints and integral
  numbers convert exactly; a fractional number with a nondecimal radix is
  refused. Exact large-integer radix digits can differ from a host engine's
  implementation-defined formatting.
- `toSorted` with an inconsistent comparator has the order the executor's
  sorting algorithm gives it, as ECMAScript permits.
- `toLowerCase` and `toUpperCase` are the Unicode Default Case Conversion at
  **Unicode 18.0.0**, the version the pinned Rust standard library carries
  and `nanvm-lib` asserts at compile time. A host
  engine on another Unicode version may case a character assigned since
  then differently. A lone surrogate, which has no case, is kept.
- Native strings hold at most 2³² − 1 UTF-16 code units; a host engine may
  exhaust its resources sooner.
- Compiled functions carry EDAG-derived text. A native function without
  associated text is refused when conversion requests it
  ([function-source exception](../../principles/README.md#function-source-representation-exception)).

## Examples

```js
export default (...a) => [1, 2, 3, 4].filter(x => x > a[0]).map(x => x * 10).join("-");
```

Called with `0` it returns `"10-20-30-40"`; called with `2`, `"30-40"`.

## Reference

- ECMA-262: [Array objects](https://tc39.es/ecma262/#sec-array-objects), [String objects](https://tc39.es/ecma262/#sec-string-objects), [Number objects](https://tc39.es/ecma262/#sec-number-objects)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects>
