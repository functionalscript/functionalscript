# Update supported tool versions

Edit exact pins in `config/module.f.js` and the mise manifest together.
Update `.node-version` when Node changes. `engines.node` in `package.json` and
`package-lock.json` is the range consumers may use, not this pin
([CONTRIBUTING.md](../../CONTRIBUTING.md#updating-dependencies)); its minimum is
the first of `consumerNodes`, on which CI runs the packed CLI.
Refresh the mise lock on all six native platforms and commit required sidecars.
Keep supplemental archive hashes and npm package pins synchronized.

Run `./dev.sh npm run gen`, then type-check and run scoped proofs. Validate
runtime version assertions in CI on every platform before adoption. A package
with the right name may supply libraries rather than a CLI; test actual commands.
