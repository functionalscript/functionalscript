## Smart CI follow-ups

**Priority:** P3
**Status:** open

### Problem

The [success cache](../cache/README.md) skips whole jobs on identical trees
and individual checks across trees. Generator checks have no individual
entries, and local execution of the same gated steps is not yet implemented.

Source enumeration and whole-job lookup each use one native `git ls-tree`
call. Profiling the macOS Intel job configuration locally on Linux x64 at
`622ef63555` with a 299,032-object pack showed that opening the cache and
reading one check took 325 of 335 seconds. The reader decoded the same
index six times. A native Git prototype returned the same hit and identical
manifest in 13 seconds.

The [CI run 40016215099](https://github.com/functionalscript/functionalscript/actions/runs/40016215099)
showed a concurrent push advancing `build-cache` before another job published,
so that job's reports were lost. Publication now fetches and merges the remote
tip in a temporary cache worktree and retries, with a limit of ten total push
attempts. Network operations use the source checkout's configured credentials;
the source tree stays untouched.

### Tasks

- [x] Enumerate committed source inputs with one native Git invocation while
      preserving cache identities and literal paths.
- [ ] Enumerate every input read by the generators before caching the
      generated-file drift check. Keep generation and its comparison together.
- [ ] Implement local execution of the same step and gate data, recording the
      actual host tool versions and working-tree bytes. Reuse CI entries only
      when the resulting contract and inputs agree.
- [x] Measure setup cost for macOS and Windows jobs whose checks all hit.
      In [merge group 41787698434](https://github.com/functionalscript/functionalscript/actions/runs/41787698434)
      these jobs took 58 to 119 seconds each. A shared lookup now skips
      test runners for jobs that passed on the same root tree.
- [x] Use native Git for individual check lookups in `ci init`.
- [ ] Measure cache addition cost at CI scale before changing the writer.

### Related

- [Coverage over FunctionalScript proofs only](../../emergent_testing/todo/coverage-over-fjs-only.md)
- [Six CI jobs](./six-ci-jobs.md)
