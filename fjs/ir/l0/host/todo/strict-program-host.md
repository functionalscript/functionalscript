## Refuse view rows on a program host

**Priority:** P1
**Status:** wip

S3.3 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md) (C1 and C2): a host made for a program refuses every import outside §3. A host made in test mode keeps the L0 view, so unit proofs of modules that are not programs stay as they are. The loader drops the `fjs:l1-native` fallback, so a module that imports it fails to instantiate unless the proof passes those rows itself.

Linked programs no longer import `fjs:l0.frame` or `fjs:l0.same_ref`. A plain program imports the nine contract rows. Two host functions are one when their bits are, and a program host keeps one cell of one function, so those bits stay the identity the current proofs check. A debug program also imports `kind_ref`: `same` of two host references asks that check first, so a dropped or forged box still traps. The program loader offers `kind_ref` and refuses every other row outside §3.

Stacked on the C4 branch. This file is deleted when the change lands.
