## L0's little-endian marshalling, written once

**Priority:** P3
**Status:** superseded

### Problem

The L0 ABI moves strings as UTF-16 units and bigints as 64-bit words,
both little-endian, through linear memory. Each direction was written
once per width, in `nanvm/lib/src/l0/abi.rs` and in the crate
`nanvm/l0-wasm`.

### Why it stops here

S7 retires both of those implementations
([retire-l0.md](../../todo/retire-l0.md)). Unifying their marshalling
would rewrite code this repository is deleting. This file is closed
with the crate; the remaining ABI goes in the second S7 pull request.
