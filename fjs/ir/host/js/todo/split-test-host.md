## Split the counting host into the contract host and a test host

**Priority:** P3
**Status:** open

Sasha, 2026-12-14: C1 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md#7-decisions)
picked A with strict refusal; option C is this task, for later.

### Problem

[`module.mjs`](../module.mjs) is two hosts in one file. A linked program
takes the 10 imports of the host's contract (`memory`, `table`,
`data_base`, `table_base`, `fn_dup`, `fn_drop`, `fn_length`, `fn_call`,
`fn_text`, `fn_same`). Every other row (`make_string`, `make_bigint`, Words, the
Containers builders, `kind`, `to_f64`, `same`, `throw`, `make_function`,
`frame`, and host cells of kinds 4-7) is the L0 view that only modules
that are not programs reach, in unit proofs. Those L0 view rows stay on
`fjs:l0`. Today the line between them
is a refusal at run time: the host refuses a row outside the contract
unless it was made in test mode (C1).

### Task

Move the rows outside the contract into a test host built over the
contract host, so that the line is in the code:

- the contract host answers only §3 of host-contract.md and refuses
  every other import name at instantiation;
- the test host adds the L0 view rows and the kinds 4-7 cells, for the
  unit proofs that lower modules with no Any (any, records, l0, lifetime,
  containers, wasm, callbacks, print, check) and the `.mjs` proofs that
  pass `fjs:l1-native` themselves;
- no change of behaviour: every proof passes as it is.

### Order

After the rename PR of host-contract.md §8, and together with
[counting-state-in-fjs.md](./counting-state-in-fjs.md) or right after it,
so that the same file moves once. The file is deleted when the split
lands.
