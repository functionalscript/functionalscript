# Where FunctionalScript differs from JavaScript

**Status:** working note, December 29, 2026, with Sergey's decision on identity of December 30. It decides nothing and is no specification page. The entries that wait for Sergey's decision are marked **Waits for Sergey** and collected in [the last section](#10-decisions-this-list-is-waiting-for).

**Checked on:** main `3a74094e91`, Node 26.15.1 (the pinned version), Bun 1.4.5 and `fjs compile` from that commit. The IR path to WebAssembly on the JavaScript host was run on `1cbe91bd59`, earlier the same day, and not repeated.

A FunctionalScript module is a JavaScript module, and the [compatibility page][compat] promises that a successful run gives JavaScript's result "except for explicitly specified semantic exceptions". This note lists every place I could find where that does not hold, or where a JavaScript program that uses the compiler's output sees something else than it sees from the source. Each entry has a program that can be run and says who decided it.

## 1. What exists already

**The repository had no such document.** Sergey asked on December 22 that every deviation from ECMAScript be recorded in one place. The pieces are spread over these places:

- The [principles][principles] list one exception, function text, and the [failure rule][failure].
- The [member functions page][members] has a list of "native limits" (radix digits, `toSorted`, letter case, string length).
- The [static functions page][statics] says `Math.log2` is approximate.
- The [output page][output] says a code output may share one array between two calls.
- [`value-identity.md`][vi] holds the approved identity exception, with "reconcile the published contract" still an open task.
- [`refused-constructs.md`][refused] lists valid JavaScript that the compiler refuses.
- [`todo/fjs-javascript-compatibility.md`][tracker] tracks violations. It says a corpus of a few hundred modules found no accepted program with a different result.
- The [1.0 manifesto][manifesto] says that identity and numerical reproducibility are open and must be settled before the release relies on them.

**Where the list ended up.** The page [differences from JavaScript](../../../spec/principles/differences/README.md) under `spec/principles` is the list a reader of the language uses: the principles promise "explicitly specified" exceptions, and a reader looks for them there. This note stays as its record: the program behind each row, who decided it, and what was not run.

## 2. How to read the entries

**Executors compared**

| Name | What runs |
|---|---|
| source | the `.f.js` file imported by Node or Bun |
| value output | `fjs compile` to `.json` or `.data.js`: the compiler evaluates the module |
| code output | `fjs compile` to `.js`, then imported by Node or Bun |
| IR | the module lowered to the IR, emitted as WebAssembly, run on the JavaScript host |

The Rust VM was **not run** for this note. What is said about it comes from the specification pages.

**Status of an entry**

- **Specified**: a page under `spec/` outside `spec/todo` states it.
- **Approved, not published**: the language designer approved it, but the principles do not carry it yet.
- **Note only**: a `todo/` file or a design note describes it. Nobody decided.
- **Undecided**: no document covers it, or the documents contradict each other.
- **Defect**: contradicts a stated rule and nobody chose it.

**Running the examples.** [witnesses.md](./witnesses.md) holds every program whole, the calls made on it, the script that runs them and what each executor printed. A name such as `witnesses/identity.f.js` below is a section of that page.

## 3. A program computes another result

### 3.1 Two equal arrays or objects may be one

- **Status:** decided on December 30, not published. Sergey keeps identity different from JavaScript's on purpose, in the content-addressable style, from the first release. What exactly a program is promised is not written yet, and neither are the pages that still promise JavaScript's result.
- **Seen in:** code output. Not in value outputs, not in the IR.

```js
// witnesses/identity.f.js
const mk = () => [1];
export const same = () => mk() === mk();
export const other = x => same() ? x + 1 : x;
export default same();
```

| | `default` | `same()` | `other(4)` |
|---|---|---|---|
| source, Node and Bun | `false` | `false` | `4` |
| `.json` | `false` | | |
| code output | `false` | `true` | `5` |

The compiler writes `export const same=()=>true;`. It evaluates the part of a function that reads no argument once, so both calls of `mk()` answer one array.

Every operation that compares references follows (`witnesses/identity-operations.f.js`):

| Operation | Source | Code output |
|---|---|---|
| `[mk()].includes(mk())` | `false` | `true` |
| `[mk(), mk()].indexOf(mk())` | `-1` | `0` |
| `Object.is(mk(), mk())` | `false` | `true` |
| `switch (mk()) { case a: … }` | `"other"` | `"same"` |

**Who decided what.** Sergey approved the rule of [`value-identity.md`][vi] on [November 24][viok]: a `true` means equal content, and a `false` means nothing, even for `Object.is(x, x)`. The [output page][output] says the same for code outputs. The [compatibility page][compat] and the [specification's introduction][spec] still promise JavaScript's result, and the [to-do index][spectodo] says the existing rules apply "pending approval". Sergey was asked on December 29 which rule 1.0 promises: JavaScript's result in the JavaScript output, or the approved exception published. On December 30 he chose the exception (told to Sasha, who recorded it here): identity in FunctionalScript differs from JavaScript's by design, as it will on a content-addressable VM, and it does so from the first release. This note does not say more than that. Whether equal content is always one object, or the answer is only left open as [`value-identity.md`][vi] has it, is for the pages that publish the rule.

### 3.2 The answer depends on a limit inside the optimizer

- **Status:** follows from 3.1, which is decided; no document mentions it. Whether it stays depends on the rule that gets published: if a `false` means nothing, this is permitted and should be said.
- **Seen in:** code output.

```js
// witnesses/limit-10.f.js; limit-100000.f.js has 100000 in place of 10
const mk = () => { let i = 0; while (i < 10) { i = i + 1; } return [i]; };
export const same = () => mk() === mk();
export default same();
```

| Loop bound | Source | Code output, `same()` |
|---|---|---|
| `10` | `false` | `true` |
| `100000` | `false` | `false` |

The longer loop passes the compiler's count of steps, so the function stays as written. A later compiler with another count would change the answer of a program nobody edited.

### 3.3 A reference map finds a key it was never given

- **Status:** follows from 3.1, which is decided. The map's own page still promises the opposite and has to change.
- **Seen in:** code output.

```js
// witnesses/reference-map.f.js
import { empty } from '../fjs/types/ref_map/module.f.js';
const mk = () => [1];
export const find = () => { const [, m] = empty(mk(), "found"); return m(mk())[0]; };
export default find();
```

| | `find()` |
|---|---|
| source, Node and Bun | `undefined` |
| code output | `"found"` |

The [reference map page][refmap] says "two objects with equal contents are two keys" and "nothing a program computes differs between executors or runs". [`value-identity.md`][vi] lists the update of that page as an open task.

### 3.4 Two separately written functions of equal content

- **Status:** specified, in [names and identity][names]. Folding of closures with equal captures is undecided ([`value-identity.md`][vi], "closure folding").
- **Seen in:** nowhere today.

The page allows `(() => 1) === (() => 1)` to be `true`. No executor I ran does it: `witnesses/function-identity.f.js` answers `[true, false, false, false]` from the source, from both outputs and in the IR. This is a permission nobody uses yet.

### 3.5 Function text

- **Status:** specified, in [function text][fntext], for the compiler and Rust. Undecided for the IR and for a common rule across VMs. **Waits for Sergey:** the requirements for all VMs.
- **Seen in:** every output; the engines differ between themselves too.

```js
// witnesses/function-text.f.js
const add = (a, b) => { /* sum */ return a + b; };
export const text = () => String(add);
export default [String(add), `${add}`.length, String(Math.max)];
```

| | `String(add)` |
|---|---|
| source, Node | `"(a, b) => { /* sum */ return a + b; }"` |
| source, Bun | `"(a, b) => {\n  return a + b;\n}"` |
| `.json` and code output | `"($0,$1)=>$0+$1"` |
| IR | `String(f)` is refused at compile time; `f.toString()` throws a `TypeError` at run time |

Built-ins agree everywhere they compile: `function max() { [native code] }`.

**Who decided what.** The exception is in the principles. For the IR, Sasha picked one constant text on December 22 ([#4953][pr4953], open). On December 24 Sergey asked to define the requirements for all VMs first, so that pick is not final. The 20 proofs in `fjs/wasm` that fail when built to C fail on this.

### 3.6 `**` of two numbers

- **Status:** **Waits for Sergey** for the compiler: whether `fjs compile` writes the same file on every engine. Until he answers, the compiler follows our recommendation, which is that it does. Decided for the IR: the platform's `pow` (Sasha, December 22, [host contract][hostc]). No specification page says that `**` is approximate.
- **Seen in:** between engines, and inside one code output.

```js
// witnesses/power.f.js
export const power = x => x ** 10;
export const lg = x => Math.log2(x);
export default [power(1.1), lg(47.62)];
```

| | `default[0]` | `power(1.1)` |
|---|---|---|
| source, Node | `2.5937424601000023` | `2.5937424601000023` |
| source, Bun | `2.593742460100002` | `2.593742460100002` |
| code output made on Node, run on Bun | `2.5937424601000023` | `2.593742460100002` |

ECMAScript leaves the result approximate. The compiler evaluates `**` with [its own body][pow], the number nearest to the exact power, so the file it writes is the same on every engine. A `**` that stays in a function uses the engine's, so one compiled module gives two answers for one call when it runs on another engine.

`10 ** 308` is `1e+308` on Node and `1.0000000000000006e+308` on Bun. Sergey was asked on December 29 whether `fjs compile` must write the same file on every engine. No answer is recorded yet.

### 3.7 `Math.log2`

- **Status:** specified as approximate, in [static functions][statics]. That a module may hold two answers is not stated.
- **Seen in:** between engines, and inside one code output.

`Math.log2(47.62)` is `5.573495715495609` on Node and `5.57349571549561` on Bun. The compiler evaluates `log2` with its own body, so the file it writes is the same on both engines. A `log2` that stays in a function uses the engine's. Run on Bun, the code output of `witnesses/power.f.js` holds `5.573495715495609` in `default` and answers `5.57349571549561` from `lg(47.62)`.

### 3.8 Digits of `toString` with a radix

- **Status:** specified for the Rust VM, in [member functions][members] ("Native execution has these limits"). The compiler now follows the same page. **Waits for Sergey** with 3.6: it is the same question, and until he answers the compiler follows our recommendation.
- **Seen in:** between engines, and inside one code output.

| Expression | Node | Bun |
|---|---|---|
| `(1e21).toString(7)` | `"5135235413265003022600000"` | `"5135235413265003022550266"` |
| `(2 ** 70).toString(3)` | ends in `…111000000000000` | ends in `…110200210100021` |

Bun's digits are exact; V8 rounds. The compiler's own digits are exact, and it refuses a fraction with a radix other than ten, so the file it writes is the same on every engine. A call that stays in a function uses the engine's digits, a fraction's among them.

### 3.9 `toSorted` with an inconsistent comparator

- **Status:** specified, in [member functions][members]; a [P4 task][sorted] asks whether to keep it.
- **Seen in:** IR against Node.

`[3,1,2,5,4,9,7,8,6,0,11,10].toSorted(() => 1)`:

| | Result |
|---|---|
| Node, Bun, compiler | `[3,1,2,5,4,9,7,8,6,0,11,10]` |
| IR | `[10,11,0,6,8,7,9,4,5,2,1,3]` |

ECMAScript leaves this order to the implementation. With a consistent comparator all executors agree, stability included.

### 3.10 Letter case

- **Status:** specified, in [member functions][members]: Unicode 18.0.0 on the Rust VM.
- **Seen in:** not observed. The compiler and the IR gave Node's answers on my samples (`ß`, final sigma, `İ`, `ǅ`, a lone surrogate).

### 3.11 Limits

- **Status:** specified, in [failure semantics][failure] ("Resource Limits") and in the [output page][output] ("Compiler Limits").
- **Seen in:** everywhere. A program succeeds on one executor and fails on another.

| Program | Node | Other executor |
|---|---|---|
| `f(1000)` for `f = n => n === 0 ? 0 : 1 + f(n - 1)`, at module level (`witnesses/depth.f.js`) | `1000` | `fjs compile` stops with the host's stack overflow, already near a depth of 500 |
| the same `f(9000)` at run time | `9000` | IR: stack overflow |
| `a << 987654321n` for a 97-bit `a` | a result | IR: `RangeError` |

The specification also names the longest string (2³² − 1 code units on the Rust VM) and time. The compiler's failure in the first row prints an uncaught `RangeError` with a stack trace, not a message about the module.

### 3.12 A built-in name that a later edition adds

- **Status:** **Waits for Sergey**: the list of refused property names is closed for 1.x by our recommendation, stated in [built-in names][builtin].
- **Seen in:** the source and code output, on an engine of a later edition. Nothing differs today.

If a later ECMAScript edition gives arrays, strings, numbers or functions a new built-in `foo`, then `a.foo`, `a.foo?.()` and `"foo" in a` find it on the newer engine, while the compiler evaluates them as a name the value does not have.

## 4. Failures

### 4.1 Which failure comes first, and of what kind

- **Status:** specified, in [failure semantics][failure].

```js
// witnesses/failure-order.f.js
export const h = (s, a) => { let t = s.i; for (const x of a) { t = t + x; } return t; };
```

`h(null, 5)` fails in every executor, but at another place:

| | Error |
|---|---|
| source, Node | `TypeError: Cannot read properties of null (reading 'i')` |
| code output, Node | `TypeError: $16 is not iterable` |

No executor skipped a required failure or added one in anything I ran.

### 4.2 The value a failing module throws

- **Status:** specified, in the [output page][output].

`export default null.x;` (`witnesses/failure-value.f.js`) throws a `TypeError` from the source. The code output is the one statement `throw undefined;`, so a JavaScript program that catches the failure gets `undefined`. A value the program throws itself is kept: a module that fails with `throw "boom"` compiles to `throw "boom";`. The value outputs refuse such a module with `module initialization failed`.

In the IR, `encodeURIComponent` of a lone surrogate throws a string where JavaScript throws a `URIError`. That is the same rule.

## 5. What a JavaScript program sees of a compiled module

These are not results of an FJS program. They show when ordinary JavaScript imports the code output in place of the source.

### 5.1 A caller that changes a result changes later results

- **Status:** undecided. No page says what a host may do with a value it receives. **Waits for Sergey:** sharing stays (3.1), so the rule is needed.

```js
// witnesses/host-mutation.f.js
export const mk = () => [1];
```

| | `mk().push(9)`, then `mk()` | `mk() === mk()` |
|---|---|---|
| source | `[1]` | `false` |
| code output | `[1, 9]` | `true` |

The output is `const $1=[1];export const mk=()=>$1;`. Results are not frozen. If 3.1 stays, the rule "a host must not change a value it gets from FJS" has to be written down somewhere.

### 5.2 An iterable from the caller is read to the end

- **Status:** specified as behaviour, in [loops][loops] ("another iterable value: through the spread contract, before the first iteration"). Not listed as a difference: the [destructuring page][destr] says "No program here can observe the difference", which is true of FJS programs and not of a host.

```js
// witnesses/host-iterables.f.js
export const first = a => { for (const x of a) { return x; } return undefined; };
export const head = t => { const [a] = t; return a; };
```

Called with a generator that counts what it yields, up to 5:

| | `first(g())` | values taken |
|---|---|---|
| source | `1` | 1 |
| code output | `1` | 5 |

With an endless generator the source answers and the code output never returns.

### 5.3 Function names

- **Status:** specified as no compatibility question, in [names and identity][names] and the [tracker][tracker].

For `const helper = x => x + 1; export const inc = helper;` the source gives `inc.name === "helper"` and the code output `"$0"` (`witnesses/function-names.f.js`). `length` is kept in every case I tried, defaults and rest parameters included.

## 6. What is accepted

### 6.1 The compiler accepts a module that is not JavaScript

- **Status:** defect, fixed on December 30 by [#5120][pr5120]. It broke the first guarantee, that every accepted module is valid JavaScript. Since the fix the compiler refuses the bare `in` at the operator with "in must be parenthesized in a for initializer"; the parenthesized form compiles as before. The table shows the commit this note was checked on, which is before the fix.

```js
// witnesses/for-init-in.f.js
const o = { a: 1 };
export default () => { let s = 0; for (let i = "a" in o ? 0 : 5; i < 3; i = i + 1) { s = s + 1; } return s; };
```

| | |
|---|---|
| Node | `SyntaxError: for-in loop variable declaration may not have an initializer.` |
| Bun | refuses to build the file |
| `fjs compile` | writes `export default ()=>3;` |

JavaScript forbids a bare `in` in the first part of a `for` header. In parentheses, `("a" in o)`, it is valid everywhere. Of 103 syntax probes (reserved names, numeric and string literals, early errors, line breaks), this was the only one the compiler accepted and Node rejected.

### 6.2 An import of a file that Node reads otherwise

- **Status:** specified, in [imports][imports] ("Module Format").

```js
// witnesses/import-format.f.js; t.txt holds "export default 5;", c.cjs holds "export default 6;"
import t from './t.txt';
import c from './c.cjs';
export default [t, c];
```

| | Result |
|---|---|
| Node | fails: `Unknown file extension ".txt"` |
| Bun | `["export default 5;\n", 6]`: it imports `.txt` as text |
| `fjs compile` | `[5, 6]` |

The compiler reads every import without the JSON attribute as a module, whatever its extension. So here a successful result differs between Bun and FJS.

### 6.3 Valid JavaScript that is refused

This is the largest difference and has its own registers, which I do not repeat:

- [`refused-constructs.md`][refused] for the language: classes, `async`, `try`, `function`, `new`, regular expressions, `a[i]` with a key computed at run time, and more, each marked as by design, planned or open.
- [`refusals.md`][irref] for the IR path. Still open there: function text (3.5) and a guarded call of a prototype method, which Sasha kept refused.
- Import cycles and a module importing itself are refused with `circular dependency`; JavaScript allows both.

A refusal never changes a result, so none of them is a difference in the sense of sections 3 to 5.

## 7. Outputs against JavaScript's own serialization

- **Status:** specified, in the [output page][output] and in [objects][objects].

| Case | JavaScript | FJS |
|---|---|---|
| `-0` in `.json` | `JSON.stringify` writes `0` | `-0` (`witnesses/json-output.f.js`) |
| `undefined`, `NaN`, an infinity, a function in `.json` | written as `null` or dropped | refused |
| the key `"__proto__"` in a `.json` input | `JSON.parse`: an own property | the same, and written as `["__proto__"]` in `.js` so that it stays one |
| a module with named exports only, to `.json` | | refused: `no JSON spelling for undefined` |

None of these changes a value on a round trip.

## 8. Checked and found equal

So that the list above can be read as complete for what was tried:

- **Compiler against Node, 578 expressions** evaluated at compile time: array, string and number methods with edge arguments, the static functions, conversions between number, string, boolean and bigint, number formatting and parsing at the limits of binary64, bigint arithmetic, property keys and their order, spreads, optional chains. All 578 equal. The lists are not in the repository; they are kept with the project's working files.
- **Code output against source, 54 functions with 191 calls** from JavaScript, with ordinary and hostile arguments (objects with `valueOf`, sets, prototypes, `this`): all equal. The same calls written inside the module, so that the compiler evaluates them, are equal too. Sections 5.1 and 5.2 come from separate probes.
- **IR against Node, 33 groups, 592 calls:** all equal except 3.5, 3.9, 3.11 and the thrown value in 4.2. Three groups were refused at compile time, two of them for function text. They were run with [`refusals.run.mjs`](../ir/refusals.run.mjs) and a witness list of their own.
- **Modules:** a missing export and a missing default are refused as Node refuses them; one file imported under two paths, a symbolic link among them, is one module; JSON imports give `JSON.parse`'s value.
- A function that receives an impure function or an object with a getter calls it as often and in the same order as the source does. Nothing is merged or dropped there.

## 9. Not checked

- **The Rust VM.** Nothing was run on it. Sections 3.8 to 3.11 quote its pages.
- **The C backend** of the IR; it shares the runtime with WebAssembly but has its own host.
- **Deno, SpiderMonkey and browsers.**
- **A content-addressable VM**, which does not exist yet. [`value-identity.md`][vi] says its answers will differ in 3.1, 3.3 and 3.4 by design.
- The compiler run on Bun, beyond `**` and radix digits.

## 10. Decisions this list is waiting for

**Waiting for Sergey**

| # | Decision | Entries | State |
|---|---|---|---|
| 1 | Whether `fjs compile` writes the same file on every engine | 3.6, 3.8 | asked on December 29 for `**`; radix digits belong to the same answer |
| 2 | Function text across all VMs | 3.5 | Sergey asked on December 24 for requirements first; [#4953][pr4953] waits on them |
| 3 | What a host may do with a value it receives, and what it may pass in | 5.1, 5.2 | not asked yet; needed now that sharing stays |

**Decided, to be published**

- Identity (3.1, 3.2, 3.3): on December 30 Sergey chose identity that differs from JavaScript's, in the content-addressable style, from the first release. Left to do: state the exact promise, then bring the [compatibility page][compat], the [specification's introduction][spec], the [reference map page][refmap] and the site in line with it. [`value-identity.md`][vi] already lists these as open tasks.

**Not waiting for a decision**

- The `for` header (6.1) was a defect and is fixed by [#5120][pr5120].
- Everything marked *specified* is decided. Whether to keep `toSorted`'s rule (3.9) is a [P4 task][sorted].
- Where this list lives in the end: a page under `spec/principles`, once the decisions above are made.

[compat]: ../../../spec/principles/compatibility/README.md
[principles]: ../../../spec/principles/README.md
[failure]: ../../../spec/principles/failure/README.md
[fntext]: ../../../spec/principles/function-text/README.md
[spec]: ../../../spec/README.md
[spectodo]: ../../../spec/todo/README.md
[members]: ../../../spec/built-ins/member-functions/README.md
[statics]: ../../../spec/built-ins/static-functions/README.md
[refmap]: ../../../spec/built-ins/reference-map/README.md
[output]: ../../../spec/command-line/output/README.md
[names]: ../../../spec/functions/names-and-identity/README.md
[builtin]: ../../../spec/property-access/built-in-names/README.dev.md
[loops]: ../../../spec/control-flow/loops/README.md
[destr]: ../../../spec/bindings/destructuring/README.md
[imports]: ../../../spec/modules/imports/README.md
[objects]: ../../../spec/values/objects/README.md
[vi]: ../../../spec/todo/value-identity.md
[viok]: https://github.com/functionalscript/functionalscript/pull/4111#issuecomment-7135356529
[refused]: ../../../spec/todo/refused-constructs.md
[tracker]: ../../../todo/fjs-javascript-compatibility.md
[sorted]: ../../../fjs/js/prototype/todo/to-sorted-inconsistent-comparator.md
[hostc]: ../ir/host-contract.md
[irref]: ../ir/refusals.md
[pow]: ../../../fjs/types/number/pow/module.f.js
[pr4953]: https://github.com/functionalscript/functionalscript/pull/4953
[pr5120]: https://github.com/functionalscript/functionalscript/pull/5120
[manifesto]: ../../plan/manifesto.md
