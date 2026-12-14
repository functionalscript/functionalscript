## Name the JavaScript host after its contract

**Priority:** P2
**Status:** open

§8 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md): once C1-C7 are in the code (#4587, #4588), rename what still carries
NaNVM-era names. Names only, no change of behaviour.

- The import module `fjs:l0` of a program becomes `fjs:host`.
- The rows of the host's functions take names of the contract: `dup_ref` → `fn_dup`, `drop_ref` → `fn_drop`, `length` → `fn_length`,
  `text` → `fn_text`, `call` → `fn_call`, `same_ref` → `fn_same` (C7). `memory`, `table`, `data_base` and `table_base` keep their names.
- `fjs/ir/l0/host/count/` becomes the JavaScript host (`fjs/ir/host/js/`, for example), and `counting` its maker. The L0 view rows of
  the test host keep `fjs:l0` until [split-test-host.md](../count/todo/split-test-host.md) moves them.
- The goldens that print the names are regenerated; `benchmark/proof.mjs` `imports` and the Collatz proof pin the new list.

Stacked on #4588, since both edit the host and the loader. The names above are a proposal; the PR asks for Sasha's pick before it
renames anything. This file is deleted when the rename lands.
