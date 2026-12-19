# Optional linear handles and abnormal exits (R3)

Run from the repository root with
`./dev.sh node --input-type=module -e "import {proof} from './fjs/ir/wasm/optional.proof.mjs'; proof.optional()"`.
The host instantiates the checked WASM client with an independent
i64 provider, a relocated table and no FJS heap. A fresh ledger isolates
every call. See [the host proof](../../../fjs/ir/wasm/optional.proof.mjs).

## What works

A sealed type with two variants can own a handle or an empty sentinel.
Both variants are linear. A conditional joins the two narrowed results
of open and empty. A loop carries the owner on each back edge, then
`call_ref` passes it to an owning parameter. A match lends the present
handle to peek. After the match, finish consumes the original owner.
It releases the external resource only for a present handle.

| Input | Result | Exact provider events | Live |
| --- | ---: | --- | ---: |
| Empty | 0 | finish | 0 |
| Present | 42 | open, peek, finish, close | 0 |
| Trap immediately after open | engine trap | open | 1 |
| Misuse immediately after open | engine trap | open | 1 |

Each normal case ran with zero and three back edges. All cases ran
before and after mandatory inlining of choose, whose removal is checked.
The host verifies fresh ownership and exact handle identity on peek and
close. This proves behavior for this provider. A signature cannot
establish whether a foreign implementation really closes its handle.

## What the checker can express

- An unnamed arm may move the original owner. A separate probe used
  `match(o, [[['some'], null, close(o)], [['none'], null, discard(o)]])`
  with both consumers accepting the full type. The empty path released
  nothing. The present path opened and closed once. The provider must
  check the tag when given a broad argument. A single finish avoids
  exposing two consumers each valid for only part of its declared domain.
- A named arm binds a **borrow**. Giving its narrowed binding to an
  owning close would copy a linear value. This follows from the current
  [match rule](../../../fjs/ir/lifetime/module.f.js#L446). The consumer
  cannot move the narrowed payload out by naming it. A consuming match
  would need rules for invalidating the original and accounting for
  the payload on every normal and exceptional path.
- The data model describes general sums. The current checker admits
  only bool at variant construction. Extending accepted sums alone
  would still leave the borrowing rule. Copy variants currently require
  a counted type. Adding arbitrary duplication hooks would undermine
  the intended non-duplicable contract.
- If no first-class optional value crosses a boundary, branch before
  allocation and pass only the present owner. For a first-class optional
  handle, prefer the sealed provider above. It costs a provider operation
  even on the empty path. A generic optional payload independent of the
  provider remains a separate design question.

## Executable refusal cases

Run the following ES module from the repository root. It checks both
the untransformed module and the inline pipeline, stopping at the
first refusal in each. No checker changes are needed.

```js
import { call, fn, get, int, let_, make, match, only, own, sealed, signature, unit, variant } from './fjs/ir/module.f.js'
import { inline } from './fjs/ir/inline/module.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { assertEq, assertError } from './fjs/asserts/module.f.js'

const h = sealed('H', 'handle')
const some = only(h, 'some')
const sum = ['sum', [['none', unit], ['some', h]]]
const shape = { variants: ['none', 'some'], carrier: 'i64', kind: 'kind' }
const api = {
    abi: 'test:h', types: [['handle', shape]],
    functions: [
        ['kind', signature([['x', h]], int(0n, 1n))],
        ['finish', signature([own('x', h)], unit)],
        ['close', signature([own('x', some)], unit)],
    ],
}
const finish = x => call('H', 'finish', [x])
const reject = (body, expected, iface = api) => {
    const run = fn([own('h', h)], unit, body)
    const m = { imports: [['H', iface]], functions: [['run', run]], exports: ['run'] }
    assertEq(assertError(lifetime(m)), expected)
    const after = inline(m)
    assertEq(assertError(after[0] === 'ok' ? lifetime(after[1]) : after), expected)
}
reject(x => match(x, [
    [['some'], 'p', call('H', 'close', [get('p')])],
    [['none'], null, finish(x)],
]), 'run: a copy of p is needed, and handle.only(some) is linear: nothing copies it')
reject(x => let_('d', finish(x), () => finish(x)),
    'run: a copy of h is needed, and handle is linear: nothing copies it')
reject(x => match(variant(sum, 'some', x), [
    [['some'], 'p', finish(get('p'))], [['none'], null, make([])],
]), 'run: a variant of sum({ none: unit, some: handle }): the one sum of this slice is bool')
reject(finish, 'H: handle names copy variants, and only a counted type has them',
    { ...api, types: [['handle', { ...shape, copy: ['none'] }]] })
```

## Next investigation ? abandoned owners

The two traps above abandon a real external obligation. A host catch
does not resume the abandoned frame. Heap recount can reconstruct
references to reachable heap blocks. This ledger has no heap root and
recount cannot identify a file, transaction or device handle to close.
[Misuse](../../../fjs/ir/module.f.js#L378) can trap even without a
declared failing effect. Checking only calls marked `fails` misses it.

Proposed contract for discussion with Sasha:

1. On normal completion, each acquisition is released once or is owned
   by a named recipient. Borrowing never transfers cleanup duty.
2. At a recoverable exit, either unwind live owners or give a provider
   enough information to abort the failed invocation. Define the point
   of transfer across calls, especially when an import fails after
   accepting ownership. Avoid a second release after successful transfer.
3. A nested invocation may abandon only its own obligations. Test a
   parent owner borrowed by a child, a child returning an owner to the
   parent, a host callback re-entering the same instance, and a trap
   before and after each handoff. Preserve the original failure if cleanup
   fails and specify whether the instance remains usable.
4. For an unrecoverable engine trap or misuse, decide whether to poison
   the instance and require provider teardown. Discarding a WASM instance
   alone cannot release arbitrary external resources.

Compare explicit cleanup on ordinary error returns, unwind for catchable
exceptions, and a provider-owned per-invocation ledger for abrupt traps.
A ledger needs registration, deregistration and reparenting on transfer.
WASM exceptions alone do not catch every engine trap. The next experiment
should measure those costs and test cleanup failure and nested ownership
before selecting a policy. The tests here observe abandonment only.
No recovery mechanism or change to heap recount is proposed for adoption.
