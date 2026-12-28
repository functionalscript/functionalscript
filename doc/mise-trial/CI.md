# mise CI

The Ubuntu ARM64 lookup job uses the same locked mise environment as the
thirteen source and coverage jobs. It runs `mise exec -- npm start ci lookup`
to look up successes for all fourteen test jobs on the same root tree.
The `package` consumer uses pinned `setup-node` and npm-installed TypeScript.
Only after validation succeeds can the job check out the source to publish
its cache record.
The default `fjs ci` generator now requires the caller's committed mise manifest
and lock. `Setup.environment` and generated shell outputs have been removed.

The mise environment is installed before smart-cache initialization, which runs
with mise-provided Node. Cache hits skip checks and their remaining prerequisites.
On a job miss, `cov` uses its own batch of per-module coverage results.
There is no separate bootstrap Node installation. If either `node` or `package`
misses, `node` packs and uploads the `package-tarball` artifact. On a `package`
miss, the consumer waits for `node` to succeed and validates the fresh tarball
in a clean temporary directory.
Publishing also uses its own `setup-node`. Native compiler/SDK prerequisites,
i686 Linux multilib and optional runtime limitations are documented in
[the setup guide](./README.md).

`npm run gen` regenerates outputs using Node only. Manager locks and supplemental
artifact hashes are refreshed explicitly when accepted tool versions change.
