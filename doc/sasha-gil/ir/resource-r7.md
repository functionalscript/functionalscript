# R7 initialization across module boundaries

An initializer can matter even when nobody reads its result. A second,
independent obligation is to keep ordinary entries inaccessible until the
composition is ready. The specialized FAST link does not establish either
obligation for arbitrary providers. These are counterexamples to reusing
it unchanged for W4 (#4780), not evidence of a failure in its intended
production inputs.

## Separate WASM instances

[Executable witnesses](../../../fjs/ir/wasm/initialization.proof.mjs)
run Code IR through lifetime lowering and WASM emission. The imported
`Trace.mark` records observable effects outside the instance. P records 1,
Q records 2. The host explicitly chooses every call and the identity of
each binding. Its sequence is a test oracle. No production scheduler,
rollback or failure isolation is implied.

| Witness | Observed result |
| --- | --- |
| order | P.read and premature Q.init trap without effects. A fresh Q bound to the same P returns 11 after P then Q initialize, trace [1,2]. |
| independent | Identical instantiation order permits [1,2] and [2,1]. The import graph alone cannot choose between observable schedules. |
| rawRepeat | Calling successful P.init again gives [1,1]. The export has no once-only guarantee. |
| diamond | One shared P gives [1,2,3,4]. Two instances of the same compiled P give [1,1,2,3,4]. Both roots return 23, so comparing values alone misses the difference. |
| firstFailure | P traps after 1. Q's start marker 3 never appears. The exception skips ordinary entry and both guarded reads trap. Only an explicit unsafe retry produces [1,1]. |
| partialFailure | Q traps after P succeeded and Q recorded 2. Q.read traps, P still returns 10. A fresh Q with the same binary and fault disabled in the import returns 10 with [1,2,2]. Replacing Q neither rolls back its effect nor reruns P. |
| cyclic | A host forwarding function closes the import cycle. Either first initializer traps reading its unready peer on fresh instances, trace []. |

The replacement experiment shows what raw instances permit. It cannot
establish that reusing P is safe when Q may have mutated external state.
For a cycle inside one module, two getters hide the reads behind calls.
`checkPlain` refuses with `a: b is read before init evaluates it`.
`lateConstants` identifies only b. After `guardLate`, initialization traps.
This is a strict read cycle, not a reason to ban recursive function imports.

## Static link

The eighth witness, `staticLink`, uses the existing
[FAST linker](../../../fjs/ir/from_fast/link/module.f.js).
The separate P import shape fails with
`L1 imports Trace, and the program Trace P`. To exercise merging, both
parts instead import Trace and a retained dependency uses `self.l1.read`.

- Declare P mandatory in the oracle. Standalone P records 1 then traps.
  With no reference from the program, link keeps only the program constant.
  Linked init records only 2 and the entry returns 20. The linker has no
  indication of the oracle's mandatory root.
- With an explicit dependency, P precedes Q, trace [1,2], result 10.
  Merge rebuilds constants from type and value, dropping the readiness
  flags. Before init the linked entry returns the default 0.

The following smaller probe also applies
[guardLate](../../../fjs/ir/check/module.f.js) after link. Run as an ES
module at the repository root. There is no late read during initialization
to trigger insertion of a guard. The external call still observes 0.

```js
import { assertEq, assertOk, assertStructurallySame } from './fjs/asserts/module.f.js'
import { call, constant, f64, fn, lit } from './fjs/ir/module.f.js'
import { link } from './fjs/ir/from_fast/link/module.f.js'
import { guardLate, lateConstants } from './fjs/ir/check/module.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { compiledOf } from './fjs/ir/wasm/proof.mjs'
const part = value => ({
    imports: [],
    constants: [['v', { type: f64, guarded: true, value }]],
    functions: [['read', fn([], f64, constant('self', 'v'))]],
    exports: ['read'],
})
const p = part(lit(f64, 10))
const q = part(call('self', 'l1.read', []))
const joined = assertOk(link(p)(q))
assertStructurallySame(assertOk(lateConstants(joined)), [])
const final = assertOk(guardLate(joined))
const { read, init } = new WebAssembly.Instance(compiledOf(assertOk(lifetime(final))), {}).exports
assertEq(read(), 0)
init()
assertEq(read(), 10)
```

## Recommendation for W4

1. Specify mandatory initialization roots separately from ordinary export
   reachability. Preserve them through pruning or refuse unsupported plans.
2. Schedule by bound instance identity. Require dependency order and an
   explicit stable order for otherwise independent observable effects.
   Refuse unschedulable strict dependencies before effects where known.
3. Gate ordinary public entry until the whole plan succeeds. Permit the
   internal reads needed from ready dependencies. Stop at the first failure,
   retain failure state and forbid implicit retries. Treat replacement as
   a separate recovery decision requiring provider guarantees.

Compare the same traces and early calls against a future composed path
before choosing a representation. No IR, checker, linker or host change
is required for this investigation.

## Reproduction

Base `dfa71fb0fa255512f36dd6d1020169f0a67fcfad`. From the repository root
with dependencies installed, run in PowerShell.

```powershell
.\dev.ps1 node --input-type=module -e "import {proof} from './fjs/ir/wasm/initialization.proof.mjs';for(const [k,f] of Object.entries(proof)){try{f();console.log(k,'passed')}catch(e){console.log(k,e);process.exitCode=1}}"
.\dev.ps1 tsc --diagnostics --pretty false
Set-Location fjs/ir/wasm
..\..\..\dev.ps1 node --test ../../emergent_testing/all.test.mjs
..\..\..\dev.ps1 npm start test
..\..\..\dev.ps1 npm start cov node
```

Local results were 8/8 direct groups, successful type checking, 106/106
Node tests including the new witnesses, 58/58 scoped CLI tests and 3/3
cached coverage checks. The CLI and cached coverage counts alone do not
verify the host witnesses. The smaller post-link probe also passed.
