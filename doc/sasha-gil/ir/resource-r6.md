# R6. Typed contracts and instance binding

[Executable witnesses](../../../fjs/ir/wasm/compatibility.proof.mjs) on
`dfa71fb0fa255512f36dd6d1020169f0a67fcfad`. Run from the repository root:

```sh
./dev.sh node --input-type=module -e "import {proof} from './fjs/ir/wasm/compatibility.proof.mjs';for(const [k,f] of Object.entries(proof)){f();console.log(k,'passed')}"
cd fjs/ir/wasm
../../../dev.sh node --test ../../emergent_testing/all.test.mjs
```

A client opens a linear token and calls B.visit. If the client lends the
token, it closes it after the call. If B accepts an owner, B closes it
after peek. Both sides independently pass lifetime and check. The test
compares the client's actual checked import and B's actual checked
function with the existing sameShape, then **deliberately** binds even
mismatches. It uses direct WASM exports, no JavaScript coercion adapter.
The raw [ledger](../../../fjs/ir/testlib.f.js) supplies the external
handle operations. Two instances of that code have independent memories.
A live bit and event trace per instance are the test oracle.

## Six bindings

All six instantiate. All expose visit as (i64) -> f64. Parameter names
differ even in the positive controls.

| Client expects | B implements | Binding | sameShape | run | Physical outcome |
| --- | --- | --- | --- | --- | --- |
| borrow | borrow | same | true | 1 | client closes once |
| own | own | same | true | 1 | B closes once |
| borrow | own | same | false | trap | B closes, then client tries to close again |
| own | borrow | same | false | 1 | token 1 still live |
| own Token.res | own Other.res | distinct names and tables | false | 1 | A's token left live, unrelated token closed |
| own Token.res | own Token.res | same name, distinct tables | true | 1 | same wrong release |

The premature case records open, peek, close. The second close traps
before it can log a second release. The abandoned case records open,
peek. In both wrong-table cases the destination starts with a live
token whose bits coincide with A's next token. A records only open 1.
The destination records open 1, peek 1, close 1. Looking only at the
numeric answer or the total live count across both tables misses the
wrong identity. These are disposable test memories.

The last case is an instance-wiring error. Even matching nominal
signatures do not establish agreement on the handle namespace.
A shared provider binding or an independently verified translation is
needed wherever raw capabilities cross tables. Sharing a module binary
does not share its instance state. Immutable values with a self-contained
representation need not have this same restriction.

## What is checked where

- [sameShape](../../../fjs/ir/check/binding/module.f.js) compares parameter
  count, ordered types, ownership modes and result type. It ignores
  parameter spelling. It sees the module names inside sealed types.
  Both ownership substitutions and the differently named type are
  detectable when the two typed endpoints are available.
- Local validation checks each body against its declared imports.
  [R5](./resource-r5.md) separately exercises a mismatched nominal value
  inside one module. In R6 the mismatch arises only in choosing the
  provider for an otherwise consistent import.
- [Existing checks](../../../fjs/ir/check/module.f.js#L1420) compare
  additional marks for instruction interfaces. The
  [Heap selection check](../../../fjs/ir/from_fast/composition/module.f.js#L41)
  checks export availability, shape, counts and root for its particular
  dependency. Neither is a general validator of these foreign bindings.
- WASM validation and instantiation establish machine-level compatibility.
  They do not check IR ownership, nominal type names or table provenance.

## Marks beyond shape

| Mark | Why composition must consider it |
| --- | --- |
| fails | The interface declares the effect and the checker infers it for a body. A provider that may fail can invalidate a non-failing assumption. Misuse is outside this effect. |
| returns | Names an owned argument given back. The [emitter](../../../fjs/ir/wasm/module.f.js#L747) omits the import result and rereads that argument. Compare parameter positions after renaming. |
| counts | Describes ownership operations on copyable bits. A shape match alone says nothing about duplication or release. |
| root | Describes park, parked or unroot operations on the Heap root table. Identical words may carry different obligations. |

The following ES module checks which fields affect sameShape. These
synthetic comparisons isolate the predicate and do not assert that
arbitrary combinations of marks pass the checker. The second part
actually checks, emits and binds a round trip. Adding returns alone
leaves sameShape true and causes a WebAssembly.LinkError against the
ordinary returning export.

```js
import { assert, assertOk } from './fjs/asserts/module.f.js'
import { call, fn, own, sealed, signature, u, unit } from './fjs/ir/module.f.js'
import { sameShape } from './fjs/ir/check/binding/module.f.js'
import { token } from './fjs/ir/testlib.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { compiledOf, definingLedger, thrown } from './fjs/ir/wasm/proof.mjs'

const t = sealed('Token', 'res')
const back = signature([own('r', t)], t)
const word = signature([['w', u(64)]], u(64))
for (const [s, mark] of [
    [back, { fails: true }], [back, { returns: 'r' }],
    [word, { counts: 'dup' }], [word, { root: 'parked' }],
]) { assert(sameShape(s, { ...s, ...mark })) }
assert(!sameShape(back, { ...back, result: u(64) }))
const load = (m, imports) => new WebAssembly.Instance(compiledOf(assertOk(lifetime(m))), imports).exports
const a = load(definingLedger, { 'fjs:l0': { memory: new WebAssembly.Memory({ initial: 1 }) } })
const b = load({ imports: [token], functions: [['back', fn([own('x', t)], t, x => x)]],
    exports: ['back'] }, { 'test:token': a })
const client = s => load({
    imports: [token, ['B', { abi: 'test:b', types: [], functions: [['back', s]] }]],
    functions: [['run', fn([], unit, () => call('Token', 'close', [
        call('B', 'back', [call('Token', 'open', [])]),
    ]))]], exports: ['run'],
}, { 'test:token': a, 'test:b': b })
client(back).run()
assert(a.live() === 0)
assert(thrown(() => client({ ...back, returns: 'r' })) instanceof WebAssembly.LinkError)
```

## Implication for the composition work in #4779

In the instance case, both imports literally name Token and the same
test:token ABI. Both ledgers are instantiated from the same binary.
The client is bound to instance A and B.visit to a second instance,
each allocating the same first ID in independent memory. Even identical
declarations and identical code do not imply identical underlying state.

For static IR composition, resolve all uses of this capability to one
authority before erasure. For separate WASM instances, also verify the
actual wiring at instantiation. Distinct wrappers can legitimately share
one authority, so comparing wrapper identities alone is too restrictive.
This is a criterion for the [generated-component experiment](https://github.com/functionalscript/functionalscript/pull/4779),
not a choice of API.

## Recommendation for W4

Before erasing typed declarations, resolve a required member to an
actual export and compare shape. Check the relevant effects, ownership
marks and binding convention separately. For instance-relative resources,
preserve the binding of the defining authority throughout the composed
graph. A type name alone cannot select a storage instance. Treat an
unverified external provider as a trust assumption.

The experiment does not implement a linker, infer every allowed effect
substitution or establish that foreign code fulfills its promises.
Next, test the six bindings against an actual composition plan. Expect
both matching cases to pass, both mode mismatches and the nominal
mismatch to be refused, and split tables to require evidence of a shared
namespace or a suitable adapter. Keep this distinction visible even if
the implementation resolves all bindings before emission.
