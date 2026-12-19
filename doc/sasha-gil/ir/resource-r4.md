# R4. Who owes cleanup when a call fails?

[Executable host proof](../../../fjs/ir/wasm/recovery.proof.mjs) on
`5b97732d39ca74daf73967505ae7b1d1c483685a`. From the repository root:

```sh
./dev.sh node --input-type=module -e "import {proof} from './fjs/ir/wasm/recovery.proof.mjs'; for (const [name,run] of Object.entries(proof)) { run(); console.log(name,'passed') }"
cd fjs/ir/wasm
../../../dev.sh node --test ../../emergent_testing/all.test.mjs
```

The proof runs a checked Code IR client through lifetime, check, emit,
binary writing and WebAssembly instantiation. The shared external provider
is a test double with a separate WebAssembly memory. No client can read
that memory. Its live bit is an oracle for the test. The recovery code
chooses its action from the ownership record alone.

## Transfer has two boundaries

From the IR client's perspective, the argument to the owning import
`send` is moved. The client has no second use of it, even if the call
returns an error. Separately, the external adapter must know who will
clean up if the import throws. Registration in this experiment precedes
publication of the handle. After validating the capability, `accept`
changes the slot from caller to provider. That single write is the
commit point in this synchronous fixture. There is no callback between
validation and commit.

| send outcome | Owner when unwinding starts | Action | Final live / attempts |
| --- | --- | --- | --- |
| Returns 42 | Already released | Provider finished normally | 0 / 1 |
| Returns error code -1 | Already released | Provider consumed even on error | 0 / 1 |
| Throws before acceptance | Calling entry | Entry adapter cleans up | 0 / 1 |
| Throws after acceptance | Provider | Adapter leaves it live, provider later releases | 0 / 1 |

Both throws use the **same exception object**. The after case checks
one live resource and zero attempts before provider cleanup. Always
closing at the caller would violate the transfer. Always forgetting
the handle would leak the before case. Returning a still-owned handle
on a normal failure would require an explicit return contract.

The experiment marks send and callback with `mayFail`. This describes
a possible exit, without identifying the acceptance point. An IR
[misuse](../../../fjs/ir/module.f.js#L385) can trap outside that effect.
No new IR feature was needed to test this boundary.

## Readiness and disposal authority

A non-poisoned domain may still be busy. An outstanding provider owner
or unresolved attempt occupies the slot. Entry refuses with `busy`
before calling WASM. The post-acceptance witness checks the busy refusal,
preservation of the provider owner and entry again after settlement.

Each wrapper records the capability issued at each depth. Disposal checks
that exact generation before attempting cleanup. The stale disposal
witness retires an old wrapper, reuses its domain ID at both depths and
calls the old disposal again. Both new owners survive. Failed disposal
by the new wrapper leaves both attempts unresolved. Neither stale
disposal nor opening another wrapper clears them.

## Reentry and isolation

The outer entry borrows its owner to a host callback. The callback
re-enters the same instance and catches the child failure.

- **Recognized exception.** The child fails before acceptance. Its slot
  is released. The callback validates the original borrow again and
  returns. The parent transfers its own still-valid handle and returns
  42. Both slots end released with one attempt each.
- **Trap or misuse.** Both produce a WebAssembly RuntimeError. The
  wrapper marks the domain poisoned and the callback propagates the
  failure. It cannot return normally into the suspended parent. Both
  slots are still live after unwinding. A new entry is refused. Disposal
  runs only at depth zero, child first, then parent. Two disposals
  produce one attempt and one successful release per slot.
- **Shared provider.** A second domain has already transferred a live
  handle to the same provider. Disposal of the first leaves it live
  and the second domain unpoisoned. The provider releases it separately.
- **Replacement without disposal.** Discarding the first entry wrapper
  and running a new instance successfully leaves the first slot live.
  Explicit external cleanup is required. This test makes no assertion
  about GC timing.
- **Stale capability.** The provider rejects a previous generation
  after slot reuse, a wrong scope and a different domain's active
  handle. This test exercises the provider directly. The two low bits
  identify one of four slots. The example assumes no generation wrap
  and no adversarial forging.

## An attempt is observable even if release fails

The provider marks an obligation attempted before the first fallible
release action. Both injected failures report the same cleanup error.
An independent parent cleanup still runs after the child cleanup fails.
The original engine trap and the two cleanup failures are inspected
separately.

| Fault on each slot | Attempts after repeated disposal | Live per slot | What the caller knows |
| --- | ---: | ---: | --- |
| None | 1 | 0 | Released |
| Before physical release | 1 | 1 | Unresolved |
| After physical release, before acknowledgement | 1 | 0 | Unresolved |

The second disposal makes no new attempts. An empty list of new errors
does not clear a previously unresolved obligation. Blind retry could
release a reused handle. At most one attempt prevents that retry but
cannot guarantee successful release. A real provider would need a
reliable outcome query, idempotent release by stable identity, or
explicit reconciliation of uncertain outcomes.

## Alternatives and limits

| Choice | What the witnesses support | Remaining cost or limitation |
| --- | --- | --- |
| Explicit status return | Both ordinary paths discharge ownership | Does not run after an engine trap |
| Catch a declared provider exception | A child can fail while its parent continues | Needs a known transfer point and intact parent invariants |
| Replace the instance alone | Fresh calls work | Old obligations survive |
| Poison and clean up through the provider | Stops reentry and isolates abandoned slots | Requires external registration, scope ownership and an unresolved state |
| Exception unwinding | Candidate for catchable failures | Not exercised here. Cannot assume handlers run for bare traps |

This is a bounded experiment with two independent clients, two entry
depths and one handle per entry. The gate assumes all entries pass
through it and the callback cooperates. Poisoning does not interrupt a
suspended WASM frame by itself. The provider and entry adapter are
trusted. There is no concurrent execution, provider crash, arbitrary
reparenting or durable storage. Shared mutable client memory could
require a larger isolation boundary. No overhead measurements were made.

Keep [FJS host recovery](./host-contract.md#L184-L209) for the managed
values it covers. Neither recount nor the host's entry depth identifies
this external ledger. The test uses a recognized host exception and
does not reclassify a FunctionalScript throw. No production changes.

**Decision for Sasha.** Should a provider be allowed to opt into
continued execution only for failures with a specified acceptance
point, known surviving ownership and intact runtime invariants? For
unclassified traps and misuse, the evidence favors blocking entry,
propagating through affected callbacks and arranging external teardown
when quiescent. Before adopting this policy, test real provider failure
semantics, especially unknown release outcomes and shared state.
