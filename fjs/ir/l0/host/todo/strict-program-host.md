## Refuse view rows on a program host

**Priority:** P1
**Status:** wip

S3.3 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md) (C1 and C2): a host made for a program refuses every import outside §3. A host made in test mode keeps the L0 view, so unit proofs of modules that are not programs stay as they are. The loader drops the `fjs:l1-native` fallback, so a module that imports it fails to instantiate unless the host is in test mode.

Stacked on the C4 branch. This file is deleted when the change lands.
