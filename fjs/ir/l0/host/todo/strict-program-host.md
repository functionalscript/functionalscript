## Refuse view rows on a program host

**Priority:** P1
**Status:** wip

S3.3 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md) (C1, C2 and C7): a host made for a program refuses every import outside §3. A host made in test mode keeps the L0 view, so unit proofs of modules that are not programs stay as they are. The loader drops the `fjs:l1-native` fallback, so a module that imports it fails to instantiate unless the proof passes those rows itself.

C7 is A. Linked programs no longer import `fjs:l0.frame`: `frame` of a host function is misuse. `same_ref` stays the identity import. A host function handed in twice is two cells, and `same_ref` compares the JavaScript values. A plain program imports at most the nine contract rows and `same_ref`. A debug or checked program also imports `kind_ref`, which §3 does not list: Any's checked kind asks it, and `same` no longer needs it, because `same_ref` traps on a dropped or forged box. The program loader offers `same_ref` and `kind_ref`, and refuses every other row outside that set.

Stacked on the C4 branch. This file is deleted when the change lands.
