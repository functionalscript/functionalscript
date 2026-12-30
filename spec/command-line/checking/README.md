# Checking Every `.f.js`

```sh
fjs compile
```

With no arguments, `fjs compile` checks rather than compiles.

## Why

An authored `.f.js` promises that the compiler of the same revision accepts it
([file types](../file-types/README.md)). `tsc` cannot keep that promise: it accepts
source the compiler refuses, such as `export function f() { return 1; }`, which
the compiler rejects at the `function`, ``1:8 - error: `function` is not supported``
and what to write instead. This is the check that keeps it.

## What It Reads

- **Every `.f.js` under the current directory.** Under `npm run` that is
  `INIT_CWD`, so `npm start compile` from a subdirectory checks that subtree.
- **Skipped:** hidden entries and `node_modules`, as the test runner skips them.
- **Each file** is read and linked into its program exactly as every output
  begins, its imports included. Nothing is evaluated and nothing is written: a
  module that fails when it runs, `export default null.x;`, passes the check.
- **An `.f.mjs`** states the intent and makes no such promise, so it is not
  checked; one an `.f.js` imports is linked with it, and fails it when refused.

## What It Reports

Every refused file is reported on `stderr` as a compile of it would report it,
and the check goes on to the next, so one run names every file that fails.

The last line counts what the walk found:

| Result | Last line | Stream | Exit code |
|--------|-----------|--------|-----------|
| some files refused | `.f.js: 3 checked, 2 refused` | `stderr` | `1` |
| all accepted | `.f.js: 3 checked` | `stdout` | `0` |
| no `.f.js` in the tree | `.f.js: 0 checked` | `stdout` | `0` |

The count is there so that a walk from the wrong directory is visible. A tree that
cannot be listed fails in the host's words.
