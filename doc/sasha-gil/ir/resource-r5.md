# R5. Who owns an offer across two providers?

[Host proof](../../../fjs/ir/wasm/providers.proof.mjs), based on
`5b97732d39ca74daf73967505ae7b1d1c483685a`. Run from the root:

```sh
./dev.sh node --input-type=module -e "import {proof} from './fjs/ir/wasm/providers.proof.mjs'; proof.independent()"
cd fjs/ir/wasm
../../../dev.sh node --test ../../emergent_testing/all.test.mjs
```

## Boundary

A, B and the client are separate Code IR modules, individually passed
through lifetime, check, emit and WASM instantiation. A defines Token.res
and alone unseals and physically closes tokens. B accepts an owner,
borrows it to read and transfers it to a delivery import for release
through A. B also has a separate operation returning an owner unchanged.
The client calls both operations. No FJS runtime or heap is linked.

The JavaScript adapters are trusted. They model the missing information
at a foreign call boundary. A keeps the physical table in its own WASM
memory. B keeps a private receipt. The sender keeps only the pending
token. No shared ownership record is consulted. Only the test reads
A's live count and event log. A and B have distinct responsibilities,
with **one** nominal definition. This does not test multiple definitions
inside a single pre-emission module.

## First checkpoint — acceptance

One offer uses one fresh receiver adapter. The sender records the offer
before calling B. B stores the token and commits by writing accepted
before any callback. At that point the sender may still have a pending
record. Pending means that responsibility is uncertain, not permission
to release. A recognized failure on either side of the commit is the
same exception object. The sender queries B by token. A rejection is
definitive here because the synchronous call has returned or unwound.

| Failure site | Events after reconciliation or recovery | Live | B delivery attempts |
| --- | --- | ---: | ---: |
| Success | open 1, peek 1, close 1 | 0 | 1 |
| Before acceptance | open 1, close 1 | 0 | 0 |
| After acceptance before B's body | open 1, close 1 | 0 | 1 |
| Before A closes | open 1, peek 1 | 1 | 1 |
| After A closes, acknowledgement lost | open 1, peek 1, close 1 | 0 | 1 |

Before acceptance the sender settles the rejected offer through A.
After acceptance the sender leaves the live token alone. B owns recovery.
Calling recovery twice adds no second attempt. With the acceptance
query offline the sender leaves the offer pending on both failures.
Both traces are just open 1 until reconciliation. When the query becomes
available, the sender handles only rejection and B handles acceptance.

## Additional bounded probes

The same cases run before and after inlining the client's offer and B's
read helper. Both helper removals are checked. A is unchanged.

- B invokes a nested client after accepting token 1. A second B adapter
  accepts token 2 and fails. Both are live until child recovery. B then
  reads and closes token 1. A subsequent round trip returns token 3 from
  B to the client for close. The exact trace is open 1, open 2, close 2,
  peek 1, close 1, open 3, close 3. This is synchronous nesting with
  separate adapters. The round trip does not test a failed handback.
- A raw uncertain close stays unresolved. The fixture tests an extra
  one-token receipt at A's adapter. Querying A before retrying and
  repeating an idempotent close both produce exactly one physical close.
  After a lost acknowledgement, querying costs one total close request
  plus the query, while idempotent replay costs two close requests. A
  failure before delivery costs one eventual close request in either
  case. These are operation counts, not timing measurements.
- The optional acknowledgement wrapper assumes no failure between A's
  physical release and its local receipt. Neither policy solves a crash
  in that interval. Likewise, rejection cleanup assumes a reliable
  direct call to A. One issuer, no ID reuse, no concurrent offers per
  adapter, no forged receipts and no provider restart are assumed.

## Refusals before emission

Run each JS block below as an ES module from the repository root.
The current diagnostics omit the defining module in the nominal mismatch,
so two distinct types display as res. The valid final client separately
demonstrates the boundary of the existing L1 linker.

```js
import { assertEq, assertError, assertOk } from './fjs/asserts/module.f.js'
import { call, fn, let_, own, sealed, signature, unit } from './fjs/ir/module.f.js'
import { token } from './fjs/ir/testlib.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { inline } from './fjs/ir/inline/module.f.js'
import { link } from './fjs/ir/from_fast/link/module.f.js'
import { definingLedger } from './fjs/ir/wasm/proof.mjs'
const t = sealed('Token', 'res')
const other = ['Other', { abi: 'test:other', types: token[1].types, functions: [] }]
const take = x => call('B', 'take', [x])
const sink = ['B', {abi: 'test:b', types: [], functions: [['take', signature([own('x', t)], unit)]]}]
const check = (params, body, reason) => {
    const m = {imports: [token, other, sink], functions: [['f', fn(params, unit, body)]], exports: ['f']}
    const after = inline(m)
    assertEq(assertError(lifetime(m)), reason)
    assertEq(assertError(after[0] === 'ok' ? lifetime(after[1]) : after), reason)
}
const copy = 'f: a copy of r is needed, and res is linear: nothing copies it'
check([['r', t]], take, copy)
check([own('r', t)], r => let_('d', take(r), () => take(r)), copy)
check([own('r', sealed('Other', 'res'))], take, "f: B.take's x is res, not res")
check([], () => call('B', 'take', []), 'f: B.take takes one argument, not 0')
const valid = { imports: [token], functions: [
    ['use', fn([own('r', t)], unit, r => call('Token', 'close', [r]))],
], exports: ['use'] }
assertOk(lifetime(valid))
assertEq(assertError(link(definingLedger)(valid)), 'L1 imports Memory, and the program Token')
```

## Negative control — ownership disappears at the raw ABI

The following deliberately binds an owning import to a borrowing export.
B reads without consuming. The local checks accept both modules, WASM
accepts the matching numeric signatures, and the result is correct while
one token leaks. The ledger is a disposable test instance.

```js
import { assertEq, assertOk } from './fjs/asserts/module.f.js'
import { call, f64, fn, own, sealed, signature } from './fjs/ir/module.f.js'
import { token } from './fjs/ir/testlib.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { compiledOf, definingLedger } from './fjs/ir/wasm/proof.mjs'
const type = sealed('Token', 'res')
const b = { imports: [token], functions: [
    ['take', fn([['x', type]], f64, x => call('Token', 'peek', [x]))],
], exports: ['take'] }
const c = { imports: [token, ['B', { abi: 'test:b', types: [], functions: [
    ['take', signature([own('x', type)], f64)],
] }]], functions: [
    ['run', fn([], f64, () => call('B', 'take', [call('Token', 'open', [])]))],
], exports: ['run'] }
const load = (m, imports) => new WebAssembly.Instance(compiledOf(assertOk(lifetime(m))), imports).exports
const a = load(definingLedger, { 'fjs:l0': { memory: new WebAssembly.Memory({ initial: 1 }) } })
const receiver = load(b, { 'test:token': a })
const client = load(c, { 'test:token': a, 'test:b': receiver })
assertEq(client.run(), 1)
assertEq(a.live(), 1)
```

## Implication for composition

Compare defining identity, ownership mode, argument/result types and
failure obligations while typed interfaces are still available. Check
how adapters settle failures separately. A matching WASM signature or
a successful return alone cannot establish ownership safety. This
experiment leaves common runtime reuse, generic linking and the FJS
heap recovery contract unchanged. No new primitive is required for
the tested trusted adapters.

The next decision is whether to require a definitive acceptance query
on exceptional handoff, restrict foreign calls to a simpler always-consume
contract, or declare unresolved transfers fatal to the affected domain.
A query needs a stable operation identity and a specified lifetime for
receipts. The token number alone is insufficient once handles can be
reused or returned and offered again.
