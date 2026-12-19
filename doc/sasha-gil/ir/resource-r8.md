# R8 memory across independently emitted modules

A layout gives sizes. A binding chooses a memory and places ranges in it.
Neither fact limits which in-bounds addresses a module can read. For W4,
record the actual memory binding and live ranges before instantiation.
Keep scratch private unless the caller can establish that no live bytes
are needed across calls that reuse it.

## What the existing checks establish

- [layoutScratch](../../../fjs/ir/wasm/proof.f.js) checks the emitted
  custom section. [layoutOf](../../../fjs/ir/wasm/layout.mjs) decodes
  data bytes, scratch bytes and table entries.
- [The loader](../../../fjs/ir/l0/host/load.mjs) supplies one module's
  layout to a host factory. [JS host proofs](../../../fjs/ir/host/js/proof.mjs)
  cover string construction and word transfers with scratch after data.
- [standaloneMemory](../../../fjs/ir/wasm/proof.mjs) exercises memory
  instructions. R8 varies the bindings of two live instances and observes
  what one reads after the other acts.

## Experiment

[Five host proofs](../../../fjs/ir/wasm/placement.proof.mjs) compile A
and B independently via Code IR. Each declares 8 data bytes, 8 scratch
bytes and zero table entries. The active UTF-16 segments contain AAAA and
BBBB. The test host checks the literal address and uses the unit count as
a test handle. All observed bytes come from emitted Memory instructions.
The ordinary imported functions bind directly to the other instance's
exports. All addresses below are hexadecimal, with exclusive ends.

| Case | Binding | Observation |
| --- | --- | --- |
| separate | A and B each start at 100 in distinct memories | A reads 41 locally. A passes the same address to B and gets 42. |
| disjoint | Same memory, A at 100, B at 110 | B reads 41 at A's address. A can also read 42 at B's address. A's live scratch survives a nested B write. |
| activeSegment | B then A at 100 in one memory | B reads 42 before A is instantiated and 41 afterwards. No call to an A writer is needed. |
| scratchOverData | A data [100,108), B data [108,110) | Data segments are disjoint. A's scratch write at 108 changes B's first unit from 42 to 41. |
| sharedScratch | Separate data at 100 and 110, both scratch slots at 118 | Sequential calls return 41 then 42. A writes 41, calls B and reloads 42. Both data heads remain intact. |

The shared slot is an intentional host binding through Words.scratch.
Each call writes only two bytes of its eight-byte allowance. The nested
case changes only the lifetime of the first write relative to the second.
A sequential success cannot establish safety under nesting or reentry.

## Contract boundary

Treat four guarantees independently.

1. Memory identity. Resolve each offset in the intended memory object.
2. Persistent placement. Preserve live data through later active segments
   and scratch writes.
3. Temporary placement. Keep simultaneously live scratch ranges disjoint,
   including across nested calls. Reuse requires a lifetime argument.
4. Authority. Correct placement alone provides no isolation between
   modules that can issue loads and stores against the same memory.

Passing a u(32) does not transfer a typed resource reference or ownership.
A raw address crosses the existing interface as a u(32) through Peer.read.
It carries no memory identity, bounds or permission. Even with disjoint
placements, access to the imported memory permits cross-region loads.
The experiment does not transfer an owned FJS object or establish that a
copied string changes when its source bytes change. The data remains
live here because the test explicitly rereads it.

For composition, check active segment placement before the engine writes
it, including any other live data or scratch. Establish which memory an
address refers to at the consuming operation. Across separate memories,
require an explicit bridge or provider operation if the same payload is
needed. With shared memory, distinguish a cooperative placement convention
from enforced isolation. Require a lifetime argument for scratch reuse,
including nested calls, or allocate disjoint slots. These are candidate
obligations for composition. No production loader, checker, table handling
or IR change is part of R8.

## Reproduction

Base `852a6536b3c2e0df10439e379ff82b4048b7110e`. From the repository
root in PowerShell after installing dependencies, run

```powershell
.\dev.ps1 node --input-type=module -e "import {proof} from './fjs/ir/wasm/placement.proof.mjs';for(const [k,f] of Object.entries(proof)){f();console.log(k,'passed')}"
.\dev.ps1 tsc --diagnostics --pretty false
Set-Location fjs/ir/wasm
..\..\..\dev.ps1 node --test ../../emergent_testing/all.test.mjs
..\..\..\dev.ps1 npm start test
..\..\..\dev.ps1 npm start cov node
```

Local results with Node 26.15.0 were 5/5 direct cases, successful type
checking, 107/107 Node tests including the five new cases, 58/58 CLI
tests and 3/3 cached coverage checks. The Node run exercises the host
proofs directly.
