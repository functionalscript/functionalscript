# Runtime-selected ownership (R2)

Run from the root with `./dev.sh node --input-type=module -e "import {proof} from './fjs/ir/wasm/proof.mjs'; proof.dynamicResource(); proof.definingResource(); proof.standaloneResource.trapped()"`.
For the combined native suite, run `../../../dev.sh node --test ../../emergent_testing/all.test.mjs` from `fjs/ir/wasm`.
The host proof checks a fresh WASM provider and consumer for each case.
The table starts at index 1. The selector is inlined in the second run
and the test checks its removal. The owning indirect call remains.

| Choice | Result | Events in provider memory | Live |
| --- | ---: | --- | ---: |
| 0 | 10 | open 1, close 1 | 0 |
| 1 | 1 | open 1, peek 1, close 1 | 0 |

The client passes ownership to `apply`, then through `call_ref`.
Only the provider unseals the owner for release in `close`. The provider
implements the bookkeeping. The IR cannot verify an external ledger's honesty.

## Refusal reproducer

Run this ES module from the root with the development Node environment.
Both clients must fail lifetime checking before and after the inline pass.

```js
import { call, call_ref, codeOf, fn, let_, own, sealed, unit } from './fjs/ir/module.f.js'
import { token } from './fjs/ir/testlib.f.js'
import { lifetime } from './fjs/ir/lifetime/module.f.js'
import { inline } from './fjs/ir/inline/module.f.js'
import { assertEq, assertError, assertOk } from './fjs/asserts/module.f.js'

const t = sealed('Token', 'res')
const take = fn([own('r', t)], unit, r => call('Token', 'close', [r]))
const send = r => call_ref(codeOf('take'), [r])
for (const run of [
    fn([['r', t]], unit, send),
    fn([], unit, () => let_('r', call('Token', 'open', []), r =>
        let_('done', send(r), () => send(r)))),
]) {
    const m = { imports: [token], functions: [['take', take], ['run', run]], exports: ['run'] }
    for (const c of [m, assertOk(inline(m))]) {
        assertEq(assertError(lifetime(c)), 'run: a copy of r is needed, and res is linear: nothing copies it')
    }
}
```

The two failures are lending a borrowed parameter to an owning call
and consuming a local twice. The same refusals were observed with
`dynamicHolding`'s `apply(choose(choice), r)` replacing `send(r)`.
In a separate probe wrapping the normal transfer in
`let_('v', send(r), () => trap('after transfer'))`, both choices
trapped with the traces above and zero live handles, before and after
selector inlining. A trap *before* release is different. The existing
`standaloneResource.trapped` observes one live handle.
