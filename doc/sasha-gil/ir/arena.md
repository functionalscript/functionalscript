# An arena for some functions: what was tried, and why it waits

Experiment report (2026-12-28). **Postponed by the owner on 2026-12-28**
until the lowering runs as small tasks on main; then it is measured again.
Nothing of the arena is in the repository: the Heap code, the linking and
every measurement below are local work. This note is the record of what
was tried, the numbers, the reason for the pause and where to start again.

All times are the compiler building itself to C, the result built with
clang 18, thin LTO and PGO. Compare numbers only inside one row group: the
experiments ran on different trees and on cloud machines whose speed
drifts.

## The idea

A function that builds a lot and returns little opens an **arena**: every
block made while it runs is placed by a bump of a pointer, `dup` and `drop`
do nothing, and at the end the answer is copied out to the counted heap
and the rest is given up with no walk. Which code runs under an arena is
decided at build time, with no flag that a running program reads: a
function that can run on both sides has two versions, and a call through a
function value picks the version from a second half of the code table.

## What was measured, in order

### 1. Counting only (no arena code)

The three kinds of parallel task of the build (parsing and linking one
file, one function in an IR pass, lowering one function) hold 79.7% of the
1,200 M blocks of a self-build. 2.9% of the blocks leave an arena and must
be copied. The largest arena is 393 MB. 55% of the calls inside these
arenas go through a function value, so a second code table is needed from
the start.

### 2. Prototype on the printed C

The arena was patched into the C that the compiler prints, on a tree where
all three kinds of task run in parallel.

| | no arena | arena |
| --- | --- | --- |
| one process, CPU s | 102.8 | 84.8 (−17.6%) |
| four processes, wall s, median of 5 | 44.1 | 39.2 (−11%) |
| peak of one process, MB | 912 | 1,036 (+14%) |
| executable, MB | 23.4 | 33.8 (+45%) with a version of every function, 29.3 (+25%) with the versions one run used |

Output byte-identical. On four processes the prototype gained only when
the arena's memory was one shared mapping taken before `fork`, with a
place per process.

### 3. Which functions need a version

A sound build-time analysis that does not tell containers apart finds
6,808 of 6,859 codes reachable under an arena, so it saves nothing. The
alternative that worked in the prototype is a **restart**: a task that
meets a function with no arena version gives its arena up and runs again
as ordinary code. With the set of versions taken from one run and restart,
the times stay those of the table above and the executable grows by 25%.

### 4. The real Heap and linking (local commits)

Step 1 is an arena in the IR Heap (`regional` and `checkedRegional`
variants: open, alloc, out, close, promotion that keeps identity and
sharing, recovery that ends the arena), with host proofs and mutants.
Step 2 is the linking: marks on functions, a wrapper for each opener, a
`regions` pass that makes the versions, the second half of the code table
for WASM and C, and `build --arena <name>`. With no `--arena` every build
is byte-identical to main's. Both steps passed tsc, full coverage of
`fjs/ir` and their proofs on the base they were written on (`eb6adfe6`).

The real arena on the self-build, three rounds on a machine with nothing
else running:

| program | four processes, wall s | median | one process, wall s | median | peak of one process, MB |
| --- | --- | --- | --- | --- | --- |
| ordinary | 155.8 / 155.3 / 142.3 | 155.3 | 185.7 / 169.7 / 178.2 | 178.2 | 1,624 |
| arena on the parallel tasks | 154.2 / 162.9 / 136.5 | 154.2 | 172.9 / 168.1 / 162.9 | 168.1 | 2,796 |
| same, arena memory shared and taken before `fork` | 157.5 / 145.5 / 134.6 | 145.5 | not run | | 2,236 |
| arena also on parsing and linking a file | 148.6 / 151.1 / 136.0 | 148.6 (its ordinary: 152.3) | 185.4 / 176.5 / 146.0 | 176.5 (its ordinary: 171.6) | 2,781 |

These numbers **replace** the first measurements of the real arena,
reported earlier the same day: 195 s against 161 s on one process and
161.6 s against 160.1 s on four, with the series before them. Those were
taken while two stray processes held two of the machine's four cores. The
prototype's table in section 2 is another program on another tree and
machine, and stands as measured; that both gave the same 17.6% on one
process was a coincidence of the disturbed series.

What the series supports:

- About 6% on one process, nothing on four, for the arena as built.
- Shared memory before `fork` (tried as a patch of the printed C host
  only) has the right sign, −6% and 10% fewer page faults, but the same
  program on the same job ran between 136 and 163 s, so it is not shown.
- An arena on the lowering of one function does not fit: the build stops
  with `heap.arena_region: out of memory`, because an arena gives nothing
  back before it closes and one large function's lowering makes more
  garbage than 4 GiB of addresses hold.
- The executable is 83% larger (24.1 → 44.1 MB) with a version of every
  code.

## Why it waits

The prototype had 80% of the blocks under arenas; the real one has 21%,
because on its base only the stages after the lowering are tasks, and the
lowering, where most blocks are made, cannot be taken as one arena per
function. Until the lowering runs as small tasks, the arena costs memory,
code size and a second set of invariants for a gain that the machine's
noise hides.

## Where to start again

1. Rebase the local commits. They stand before the 8-byte container
   headers (#5067): promotion and traversal, the sizes they copy, function
   frames, empty containers and the recovery witnesses must be checked on
   the new layout.
2. Still owed for step 1: witnesses for long bigints and narrow strings.
3. The stop before a host call must go. In step 2 an arena version traps
   before it would call the host (for example the provider's `Ref.fn_dup`
   on a host reference). A valid program must not trap because an
   optimization is on: use an internal exit that restarts the opener as
   ordinary code, or refuse the opener at build time.
4. Restart is accepted in review as a design direction, with conditions:
   an ordinary version of every restartable opener, one attempt per call,
   no arena reference left, arguments and their ownership intact, no
   observable effect, an explicit exit signal and never a catch of every
   trap, restart only before promotion begins, a resource policy before
   "the arena is full" counts as a restartable exit, a stated unwind
   mechanism for C and a separate design for WASM.
5. Measure on a machine with steady timing or with instruction counters;
   the cloud machine used here has neither.
6. Open questions that were never decided: source-level names for
   `--arena` (it takes lowered names today), which functions get a
   version, and memory handed back before the close.

## Where the material is

Outside the repository, in the project's shared files, each folder with a
README of its own: `arena-measure-2026-12-28` (counting),
`arena-proto-2026-12-28` (prototype), `arena-versions-2026-12-28`
(versions and restart), `arena-step1-2026-12-28` and
`arena-step2-2026-12-28` (the real Heap and linking, with the local
commits as a git bundle and the raw measurements), and
`arena-design-2026-12-28` (the design texts and the review conditions in
full).
