# Witnesses for the list of differences

The programs behind [the list of differences from JavaScript](./README.md),
each whole, with the calls made on it and what every executor printed on main
`3a74094e91` with Node 26.15.1 and Bun 1.4.5. Nothing here is part of the build: the
programs are kept as text so that the check of every authored `.f.js` does
not read them: one of them is the defect of entry 6.1, which the compiler
refuses since #5120, after the commit these results are from.

## Running one

Save a program under its name in a scratch folder at the root of a checkout
(the reference map example imports `../fjs/types/ref_map/module.f.js`), then:

```sh
node x/identity.f.js                                # the source, as JavaScript
node fjs/fjs.mjs compile x/identity.f.js x/out.json # the value output
node fjs/fjs.mjs compile x/identity.f.js x/out.js   # the code output
```

and import `x/out.js` from a JavaScript file to make the calls. The
[script at the end](#the-script) does all of it for one program:
`node run.mjs x/identity.f.js 'm.same()' 'm.other(4)'`, with `FJS_REPO` naming
the checkout and `BUN` the Bun binary.

In the printed results `default = …` is the module's default export, a line
`call = …` one call made from JavaScript, `LOAD-FAIL` an import that failed
and `REFUSED` a compilation that failed.

## witnesses/identity.f.js

```js
const mk = () => [1];
export const same = () => mk() === mk();
export const other = x => same() ? x + 1 : x;
export default same();
```

Calls: `m.same()`, `m.other(4)`.

```
--- source, Node
default = false
m.same() = false
m.other(4) = 4
--- source, Bun
default = false
m.same() = false
m.other(4) = 4
--- fjs compile -> .json: false
--- fjs compile -> .js: export const other=($0)=>true?$0+1:$0;export const same=()=>true;export default false;
--- compiled .js, Node
default = false
m.same() = true
m.other(4) = 5
--- compiled .js, Bun
default = false
m.same() = true
m.other(4) = 5
```

## witnesses/identity-operations.f.js

```js
const mk = () => ({ k: 1 });
export const has = () => [mk()].includes(mk());
export const idx = () => [mk(), mk()].indexOf(mk());
export const is = () => Object.is(mk(), mk());
export const sw = () => { const a = mk(); switch (mk()) { case a: { return "same"; } default: { return "other"; } } };
export const dedup = () => { const a = mk(); const b = mk(); return a === b ? 1 : 2; };
export default [has(), idx(), is(), sw(), dedup()];
```

Calls: `m.has()`, `m.idx()`, `m.is()`, `m.sw()`, `m.dedup()`.

```
--- source, Node
default = [false,-1,false,"other",2]
m.has() = false
m.idx() = -1
m.is() = false
m.sw() = "other"
m.dedup() = 2
--- source, Bun
default = [false,-1,false,"other",2]
m.has() = false
m.idx() = -1
m.is() = false
m.sw() = "other"
m.dedup() = 2
--- fjs compile -> .json: [false,-1,false,"other",2]
--- fjs compile -> .js: export const dedup=()=>1;export const has=()=>true;export const idx=()=>0;export const is=()=>true;export const sw=()=>"same";export default [false,-1,false,"other",2];
--- compiled .js, Node
default = [false,-1,false,"other",2]
m.has() = true
m.idx() = 0
m.is() = true
m.sw() = "same"
m.dedup() = 1
--- compiled .js, Bun
default = [false,-1,false,"other",2]
m.has() = true
m.idx() = 0
m.is() = true
m.sw() = "same"
m.dedup() = 1
```

## witnesses/limit-10.f.js

```js
const mk = () => { let i = 0; while (i < 10) { i = i + 1; } return [i]; };
export const same = () => mk() === mk();
export default same();
```

Calls: `m.same()`.

```
--- source, Node
default = false
m.same() = false
--- source, Bun
default = false
m.same() = false
--- fjs compile -> .json: false
--- fjs compile -> .js: export const same=()=>true;export default false;
--- compiled .js, Node
default = false
m.same() = true
--- compiled .js, Bun
default = false
m.same() = true
```

## witnesses/limit-100000.f.js

```js
const mk = () => { let i = 0; while (i < 100000) { i = i + 1; } return [i]; };
export const same = () => mk() === mk();
export default same();
```

Calls: `m.same()`.

```
--- source, Node
default = false
m.same() = false
--- source, Bun
default = false
m.same() = false
--- fjs compile -> .json: false
--- fjs compile -> .js: const $0=()=>{const $1=0;let $2=$1;while(true){const $3=$2;if($3<100000){const $4=$3+1;$2=$4;continue;}else{return [$3];}}};export const same=()=>$0()===$0();export default false;
--- compiled .js, Node
default = false
m.same() = false
--- compiled .js, Bun
default = false
m.same() = false
```

## witnesses/reference-map.f.js

```js
import { empty } from '../fjs/types/ref_map/module.f.js';
const mk = () => [1];
export const find = () => { const [, m] = empty(mk(), "found"); return m(mk())[0]; };
export default find();
```

Calls: `m.find()`.

```
--- source, Node
default = undefined
m.find() = undefined
--- source, Bun
default = undefined
m.find() = undefined
--- fjs compile -> .json: REFUSED out.json - error: no JSON spelling for undefined
--- fjs compile -> .js: export const find=()=>"found";export default undefined;
--- compiled .js, Node
default = undefined
m.find() = "found"
--- compiled .js, Bun
default = undefined
m.find() = "found"
```

## witnesses/function-identity.f.js

```js
const hello = () => 0;
const o = { make: () => 0 };
const mk = x => () => x;
export const twice = () => mk(1) === mk(1);
export const fresh = () => (() => 1) === (() => 1);
export default [hello === hello, hello === o.make, mk(1) === mk(1), (() => 1) === (() => 1)];
```

Calls: `m.twice()`, `m.fresh()`.

```
--- source, Node
default = [true,false,false,false]
m.twice() = false
m.fresh() = false
--- source, Bun
default = [true,false,false,false]
m.twice() = false
m.fresh() = false
--- fjs compile -> .json: [true,false,false,false]
--- fjs compile -> .js: export const fresh=()=>false;export const twice=()=>false;export default [true,false,false,false];
--- compiled .js, Node
default = [true,false,false,false]
m.twice() = false
m.fresh() = false
--- compiled .js, Bun
default = [true,false,false,false]
m.twice() = false
m.fresh() = false
```

## witnesses/function-text.f.js

```js
const add = (a, b) => { /* sum */ return a + b; };
export const text = () => String(add);
export const add2 = add;
export default [String(add), `${add}`.length, String(Math.max), String(Object.keys)];
```

Calls: `m.text()`.

```
--- source, Node
default = ["(a, b) => { /* sum */ return a + b; }",37,"function max() { [native code] }","function keys() { [native code] }"]
m.text() = "(a, b) => { /* sum */ return a + b; }"
--- source, Bun
default = ["(a, b) => {\n  return a + b;\n}",29,"function max() { [native code] }","function keys() { [native code] }"]
m.text() = "(a, b) => {\n  return a + b;\n}"
--- fjs compile -> .json: ["($0,$1)=>$0+$1",14,"function max() { [native code] }","function keys() { [native code] }"]
--- fjs compile -> .js: export const add2=($0,$1)=>$0+$1;export const text=()=>"($0,$1)=>$0+$1";export default ["($0,$1)=>$0+$1",14,"function max() { [native code] }","function keys() { [native code] }"];
--- compiled .js, Node
default = ["($0,$1)=>$0+$1",14,"function max() { [native code] }","function keys() { [native code] }"]
m.text() = "($0,$1)=>$0+$1"
--- compiled .js, Bun
default = ["($0,$1)=>$0+$1",14,"function max() { [native code] }","function keys() { [native code] }"]
m.text() = "($0,$1)=>$0+$1"
```

## witnesses/power.f.js

```js
export const power = x => x ** 10;
export const lg = x => Math.log2(x);
export default [power(1.1), lg(47.62)];
```

Calls: `m.power(1.1)`, `m.lg(47.62)`.

```
--- source, Node
default = [2.5937424601000023,5.573495715495609]
m.power(1.1) = 2.5937424601000023
m.lg(47.62) = 5.573495715495609
--- source, Bun
default = [2.593742460100002,5.57349571549561]
m.power(1.1) = 2.593742460100002
m.lg(47.62) = 5.57349571549561
--- fjs compile -> .json: [2.5937424601000023,5.573495715495609]
--- fjs compile -> .js: export const lg=($0)=>{const $1=Math.log2;return $1($0);};export const power=($2)=>$2**10;export default [2.5937424601000023,5.573495715495609];
--- compiled .js, Node
default = [2.5937424601000023,5.573495715495609]
m.power(1.1) = 2.5937424601000023
m.lg(47.62) = 5.573495715495609
--- compiled .js, Bun
default = [2.5937424601000023,5.573495715495609]
m.power(1.1) = 2.593742460100002
m.lg(47.62) = 5.57349571549561
```

## witnesses/engine-defined.f.js

```js
export const f = () => [(0.1).toString(3), (1e21).toString(7), (2 ** 70).toString(3), (123.456).toString(36), [3, 1, 2, 5, 4, 9, 7, 8, 6, 0, 11, 10].toSorted(() => 1), 1.1 ** 10, Math.log2(47.62), 10 ** 308, "ß".toUpperCase(), (0.000001234).toExponential(), (25).toPrecision(1)];
export default f();
```

Calls: `m.f()`.

```
--- source, Node
default = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
m.f() = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
--- source, Bun
default = ["0.0022002200220022002200220022002201","5135235413265003022550266","101210022122111122111122201121110200210100021","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.593742460100002,5.57349571549561,1.0000000000000006e+308,"SS","1.234e-6","3e+1"]
m.f() = ["0.0022002200220022002200220022002201","5135235413265003022550266","101210022122111122111122201121110200210100021","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.593742460100002,5.57349571549561,1.0000000000000006e+308,"SS","1.234e-6","3e+1"]
--- fjs compile -> .json: ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
--- fjs compile -> .js: export const f=(()=>{const $0=["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"];return ()=>$0;})();export default ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"];
--- compiled .js, Node
default = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
m.f() = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
--- compiled .js, Bun
default = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
m.f() = ["0.0022002200220022002200220022002201","5135235413265003022600000","101210022122111122111122201121111000000000000","3f.gez4w97ry",[3,1,2,5,4,9,7,8,6,0,11,10],2.5937424601000023,5.573495715495609,1e+308,"SS","1.234e-6","3e+1"]
```

## witnesses/failure-order.f.js

```js
const f = x => { throw x; };
export const g = (p, q) => { const a = p.x; const b = f(q); return [b, a]; };
export const h = (s, a) => { let t = s.i; for (const x of a) { t = t + x; } return t; };
export default 1;
```

Calls: `m.g(null, 5)`, `m.h(null, 5)`.

```
--- source, Node
default = 1
m.g(null, 5) = THROWS TypeError: Cannot read properties of null (reading 'x')
m.h(null, 5) = THROWS TypeError: Cannot read properties of null (reading 'i')
--- source, Bun
default = 1
m.g(null, 5) = THROWS TypeError: null is not an object (evaluating 'p.x')
m.h(null, 5) = THROWS TypeError: null is not an object (evaluating 's.i')
--- fjs compile -> .json: 1
--- fjs compile -> .js: const $0=($1)=>{throw $1;};const $2=($3,$4,$5)=>{const $6=$5[0];return $3?[false,[$6+$4]]:[true,[$6]];};export const g=($7,$8)=>{const $9=$7.x;return [$0($8),$9];};export const h=(()=>{const $10=($11,$12)=>$2(true,$11,$12);const $13=($14)=>$2(false,undefined,$14)[1];return ($15,$16)=>((step,complete,source,initial)=>{let state=initial;for(const item of (source instanceof Array?source:[...source])){const iteration=step(item,state);if(iteration[0]){return iteration[1];}state=iteration[1];}return complete(state);})($10,$13,$16 instanceof Array?$16:[...$16],[$15.i])[0];})();export default 1;
--- compiled .js, Node
default = 1
m.g(null, 5) = THROWS TypeError: Cannot read properties of null (reading 'x')
m.h(null, 5) = THROWS TypeError: $16 is not iterable
--- compiled .js, Bun
default = 1
m.g(null, 5) = THROWS TypeError: null is not an object (evaluating '$7.x')
m.h(null, 5) = THROWS TypeError: Spread syntax requires ...iterable[Symbol.iterator] to be a function
```

## witnesses/failure-value.f.js

```js
export default null.x;
```

```
--- source, Node
LOAD-FAIL TypeError: Cannot read properties of null (reading 'x')
--- source, Bun
LOAD-FAIL TypeError: null is not an object (evaluating 'null.x')
--- fjs compile -> .json: REFUSED failure-value.f.js - error: module initialization failed
--- fjs compile -> .js: throw undefined;
--- compiled .js, Node
LOAD-FAIL thrown undefined
--- compiled .js, Bun
LOAD-FAIL thrown undefined
```

## witnesses/depth.f.js

```js
const f = n => n === 0 ? 0 : 1 + f(n - 1);
export default f(1000);
```

```
--- source, Node
default = 1000
--- source, Bun
default = 1000
--- fjs compile -> .json: REFUSED fjs/edag/host/memo/module.f.js:104 | const kept = ([size, pairs, rest], e) => { |              ^
--- fjs compile -> .js: REFUSED fjs/edag/host/operations/module.f.js:440 |                 const [bound, after] = /** @type {readonly [Values, Values]} */ ([fixed, rest]) |                                                                                 ^
```

## witnesses/host-mutation.f.js

```js
export const mk = () => [1];
export const cfg = { list: [1, 2] };
export const get = () => cfg.list;
export default 0;
```

Calls: `(()=>{m.mk().push(9); return m.mk()})()`, `m.mk()===m.mk()`.

```
--- source, Node
default = 0
(()=>{m.mk().push(9); return m.mk()})() = [1]
m.mk()===m.mk() = false
--- source, Bun
default = 0
(()=>{m.mk().push(9); return m.mk()})() = [1]
m.mk()===m.mk() = false
--- fjs compile -> .json: 0
--- fjs compile -> .js: const $0=[1,2];const $1=[1];export const cfg={"list":$0};export const get=()=>$0;export const mk=()=>$1;export default 0;
--- compiled .js, Node
default = 0
(()=>{m.mk().push(9); return m.mk()})() = [1,9]
m.mk()===m.mk() = true
--- compiled .js, Bun
default = 0
(()=>{m.mk().push(9); return m.mk()})() = [1,9]
m.mk()===m.mk() = true
```

## witnesses/host-iterables.f.js

```js
export const first = a => { for (const x of a) { return x; } return undefined; };
export const head = t => { const [a] = t; return a; };
export const two = t => { const [a, b] = t; return [a, b]; };
export default 1;
```

Calls: `(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.first(g()), n]})()`, `(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.head(g()), n]})()`.

```
--- source, Node
default = 1
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.first(g()), n]})() = [1,1]
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.head(g()), n]})() = [1,1]
--- source, Bun
default = 1
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.first(g()), n]})() = [1,1]
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.head(g()), n]})() = [1,1]
--- fjs compile -> .json: 1
--- fjs compile -> .js: const $0=($1,$2,$3)=>$1?[true,[["return",$2]]]:[true,[["normal",[]]]];const $4=[];export const first=(()=>{const $5=($6,$7)=>$0(true,$6,$7);const $8=($9)=>$0(false,undefined,$9)[1];return ($10)=>{const $11=((step,complete,source,initial)=>{let state=initial;for(const item of (source instanceof Array?source:[...source])){const iteration=step(item,state);if(iteration[0]){return iteration[1];}state=iteration[1];}return complete(state);})($5,$8,$10 instanceof Array?$10:[...$10],$4)[0];return $11[0]==="return"?$11[1]:undefined;};})();export const head=($12)=>($12 instanceof Array?$12:[...$12])[0];e…
--- compiled .js, Node
default = 1
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.first(g()), n]})() = [1,5]
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.head(g()), n]})() = [1,5]
--- compiled .js, Bun
default = 1
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.first(g()), n]})() = [1,5]
(()=>{let n=0; const g=function*(){ while(n<5){ n++; yield n; } }; return [m.head(g()), n]})() = [1,5]
```

## witnesses/function-names.f.js

```js
const helper = x => x + 1;
export const inc = helper;
export default { run: helper, other: x => x };
```

Calls: `m.inc.name`, `m.default.run.name`.

```
--- source, Node
default = {"run":<fn>,"other":<fn>}
m.inc.name = "helper"
m.default.run.name = "helper"
--- source, Bun
default = {"run":<fn>,"other":<fn>}
m.inc.name = "helper"
m.default.run.name = "helper"
--- fjs compile -> .json: REFUSED out.json - error: callable materialization requires a target compile/load boundary
--- fjs compile -> .js: const $0=($1)=>$1+1;export const inc=$0;export default {"run":$0,"other":($2)=>$2};
--- compiled .js, Node
default = {"run":<fn>,"other":<fn>}
m.inc.name = "$0"
m.default.run.name = "$0"
--- compiled .js, Bun
default = {"run":<fn>,"other":<fn>}
m.inc.name = "$0"
m.default.run.name = "$0"
```

## witnesses/for-init-in.f.js

```js
const o = { a: 1 };
export default () => { let s = 0; for (let i = "a" in o ? 0 : 5; i < 3; i = i + 1) { s = s + 1; } return s; };
```

Calls: `m.default()`.

```
--- source, Node
LOAD-FAIL SyntaxError: for-in loop variable declaration may not have an initializer.
--- source, Bun
LOAD-FAIL AggregateError: 3 errors building "for-init-in.f.js"
--- fjs compile -> .json: REFUSED out.json - error: callable materialization requires a target compile/load boundary
--- fjs compile -> .js: export default ()=>3;
--- compiled .js, Node
default = <fn>
m.default() = 3
--- compiled .js, Bun
default = <fn>
m.default() = 3
```

## witnesses/import-format.f.js

```js
import t from './t.txt';
import c from './c.cjs';
export default [t, c];
```

Beside it, `t.txt` holds `export default 5;` and `c.cjs` holds `export default 6;`.

```
--- source, Node
LOAD-FAIL TypeError: Unknown file extension ".txt" for t.txt
--- source, Bun
default = ["export default 5;\n",6]
--- fjs compile -> .json: [5,6]
--- fjs compile -> .js: export default [5,6];
--- compiled .js, Node
default = [5,6]
--- compiled .js, Bun
default = [5,6]
```

## witnesses/json-output.f.js

```js
const o = { b: 1, a: -0, 2: [1e21, 1e-7, 0.1], s: "\u2028\ud83d</script>é\u007f", n: null };
export default [o, o, { t: true }];
```

Compiled to `.json` and `.data.js`.

```
--- source, Node
default = [{"2":[1e+21,1e-7,0.1],"b":1,"a":-0,"s":" \ud83d</script>é","n":null},#1,{"t":true}]
--- source, Bun
default = [{"2":[1e+21,1e-7,0.1],"b":1,"a":-0,"s":" \ud83d</script>é","n":null},#1,{"t":true}]
--- fjs compile -> .json: [{"2":[1e+21,1e-7,0.1],"b":1,"a":-0,"s":" \ud83d</script>é","n":null},{"2":[1e+21,1e-7,0.1],"b":1,"a":-0,"s":" \ud83d</script>é","n":null},{"t":true}]
--- fjs compile -> .data.js: const $0={"2":[1e+21,1e-7,0.1],"b":1,"a":-0,"s":" \ud83d</script>é","n":null};export default [$0,$0,{"t":true}];
```

## The script

`run.mjs`, as it was run. It is a prototype: it trusts its arguments and checks nothing.

```js
// usage: node run.mjs <case.f.js> ['<call expr using m>' ...]
// Runs the source in Node and Bun, and each `fjs compile` output; prints one line per observation.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
const FJS = (process.env.FJS_REPO ?? '.') + '/fjs/fjs.mjs'
const NODE = process.execPath
const BUN = process.env.BUN ?? 'bun'
const [src, ...calls] = process.argv.slice(2)
const abs = resolve(src)
const tmp = mkdtempSync(join(tmpdir(), 'fjs-vs-js-'))
const show = `
const show = v => { const seen = new Map(); const f = v =>
  v === undefined ? 'undefined' : typeof v === 'number' ? (Object.is(v,-0) ? '-0' : String(v)) :
  typeof v === 'bigint' ? v + 'n' : typeof v === 'boolean' ? String(v) : typeof v === 'string' ? JSON.stringify(v) :
  typeof v === 'function' ? '<fn>' : v === null ? 'null' :
  seen.has(v) ? '#' + seen.get(v) : (seen.set(v, seen.size),
  Array.isArray(v) ? '[' + v.map(f).join(',') + ']' : '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ':' + f(x)).join(',') + '}');
  return f(v) }
`
const driver = (path, calls) => `${show}
let m; try { m = await import(${JSON.stringify(path)}) } catch (e) { console.log('LOAD-FAIL ' + (e instanceof Error ? e.constructor.name + ': ' + e.message.split('\\n')[0] : 'thrown ' + show(e))); process.exit(0) }
console.log('default = ' + show(m.default))
for (const c of ${JSON.stringify(calls)}) { let r; try { r = show(await (0, eval)('(m) => (' + c + ')')(m)) } catch (e) { r = 'THROWS ' + (e instanceof Error ? e.constructor.name + ': ' + e.message.split('\\n')[0]: show(e)) } console.log(c + ' = ' + r) }
`
const run = (label, exe, path) => {
  const d = join(tmp, label.replace(/\W/g, '_') + '.driver.mjs')
  writeFileSync(d, driver(path, calls))
  const r = spawnSync(exe, [d], { encoding: 'utf8', timeout: 60000 })
  console.log(`--- ${label}`); console.log((r.stdout + (r.status ? r.stderr.split('\n').slice(0, 6).join('\n') : '')).trimEnd())
}
run('source, Node', NODE, abs)
if (!process.env.NOBUN) run('source, Bun', BUN, abs)
for (const ext of (process.env.EXTS ?? 'json,js').split(',')) {
  const out = join(tmp, 'out.' + ext)
  const r = spawnSync(NODE, [FJS, 'compile', abs, out], { encoding: 'utf8', timeout: 120000 })
  if (r.status !== 0 || !existsSync(out)) { console.log(`--- fjs compile -> .${ext}: REFUSED ${(r.stderr + r.stdout).trim().split('\n').slice(0, 3).join(' | ')}`); continue }
  const text = readFileSync(out, 'utf8')
  console.log(`--- fjs compile -> .${ext}: ${text.length > 600 ? text.slice(0, 600) + '…' : text}`)
  if (ext === 'js') { const o2 = join(tmp, 'out.mjs'); copyFileSync(out, o2); run('compiled .js, Node', NODE, o2); if (!process.env.NOBUN) run('compiled .js, Bun', BUN, o2) }
}
```
