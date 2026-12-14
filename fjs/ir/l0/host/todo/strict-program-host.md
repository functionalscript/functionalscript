## Refuse view rows on a program host

**Priority:** P1
**Status:** wip

S3.3 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md) (C1 and C2): a host made for a program refuses every import outside §3. A host made in test mode keeps the L0 view, so unit proofs of modules that are not programs stay as they are. The loader drops the `fjs:l1-native` fallback, so a module that imports it fails to instantiate unless the host is in test mode.

A strict host that offers only §3 cannot instantiate every current program. Benchmark programs already import only the nine names. `programs.f.js`, `closures.f.js`, `spreads.f.js` and the sort demo still import `fjs:l0.frame`, and some of those also import `fjs:l0.same_ref`. Linked `any.frame` still calls `Functions.frame` for a host function, and linked `any.same` still calls `Ref.same_ref` for two host references. §6 lists both rows as outside the contract. C1 therefore also has to stop programs from importing them, with the same answers the current proofs check. A host refusal alone would fail those instantiations.

Stacked on the C4 branch. This file is deleted when the change lands.
