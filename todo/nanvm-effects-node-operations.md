## Implement the Node effects natively

**Priority:** P2
**Status:** open

### Problem

The native runner's loop alone does not provide the effects needed by native
FJS programs, including the self-hosted CLI.

### Proposal

Implement the same set of effects as [`fjs/effects/node/`](../fjs/effects/node/)
in `nanvm-effects-node`, preserving their observable contracts within the native
scope below. That directory defines the evolving effect set, including effects
added later; do not maintain a separate enumeration here.

The host-JavaScript `import` effect is excluded from this native task. Native
module loading belongs to the [FJS module loader](../fjs/compiler/todo/load-modules-without-import-effect.md)
and follows the [native source-loading contract](../nanvm/lib/todo/mvp-roadmap.md#post-mvp-milestone-self-hosting):
supported FunctionalScript, not arbitrary JavaScript or host modules. This does
not remove or change `import` support in existing JavaScript runners.

Build on the native runner's VM-value model. Use its minimal synchronous loop
only for effects whose observable contracts it can preserve. Effects requiring
asynchronous execution, and the execution support they need, are tracked in
[asynchronous native effects](./nanvm-effects-node-async.md), not forced through
the synchronous boundary. That work does not block the synchronous subset.

This TODO remains the overall parity task: completing the synchronous subset
alone does not complete it. Execution design and individual effect
implementation details remain unspecified here.

### Tasks

- [ ] Implement effects whose observable contracts the synchronous loop can preserve.
  - [x] Console: `write`, `read`.
  - [x] Files and directories: `mkdir`, `readFile`, `readWhole`, `readdir`, `writeFile`, `writeUtf8File`, `writeBytes`, `rm`.
  - [x] `resolveFileModule`.
  - [x] `stat`, `access`, `rename`, `rmdir`.
  - [x] `createExclusive`, `writeExclusive`, `readBytes`.
  - [x] `sandbox`, `catch`, `now`.
  - [x] `randomInt`, from `std`'s `RandomState`, not cryptographically secure
        ([doc](../nanvm/effects-node/doc/random-int.md)).
  - [x] `inflate`: a decoder with no dependency
        ([`inflate.rs`](../nanvm/effects-node/src/inflate.rs)), which answers
        zlib's own codes and messages, the 128 KiB bound as a refusal and
        `ERR_TRAILING_BYTES`. It was checked against Node's `zlib` on some
        80,000 corrupted streams, and the `inflates` case of the parity corpus
        keeps the two hosts together. A decoder in FunctionalScript is
        [its own issue](./inflate.md).
  - [ ] `test`: proposed to stay unimplemented natively, which has no test framework
        to register with ([todo](../nanvm/effects-node/todo/test-effect.md)).
  - [x] The descriptor handles `open`, `fstat`, `pread`, `close`: a handle is an
        index into the host's table of open files, as `Handle` in
        `fjs/effects/node/types.ts` allows; it is never reused, and a closed one
        is `EBADF`. A FIFO is refused rather than opened without blocking
        ([todo](../nanvm/effects-node/todo/non-blocking-open.md)).
- [ ] Complete the [asynchronous native-effects task](./nanvm-effects-node-async.md).
- [ ] Verify equivalent observable behavior against the Node runner for the full
      native scope above.
  - [x] The file operations through one corpus: `nanvm/harness/fixtures/parity.mjs`
        holds programs the Node runner (`fjs/nanvm/parity/proof.mjs`) and
        `nanvm-effects-node` (`nanvm/harness/tests/parity.rs`) both perform
        against one `expected`. Add a case there when an operation gains one.
  - [x] `catch`, `sandbox`, `now` and `randomInt`: the `thunks` case, over what they answer
        rather than the clock's value.
  - [x] `resolveFileModule` of a path: the `resolution` case. A module relative
        to a parent URL is left out, for a file URL is spelled by platform.
  - [x] The console: `nanvm/harness/fixtures/console.mjs`, performed over buffers
        by `nanvm/harness/tests/console.rs` and in a child process with held
        streams by `fjs/nanvm/parity/console.proof.mjs`.
  - [ ] What the corpus leaves out on purpose (see its header) stays open.
