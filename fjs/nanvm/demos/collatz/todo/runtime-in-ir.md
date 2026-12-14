# Run the Collatz demo with the runtime in IR

**Priority:** P2
**Status:** wip — S5 verifies the emitted imports and standalone JS-host run before this file closes

The emitted program delegates remainder, report formatting, strings and reference management to host functions. Run the same program and return the same report using linked IR implementations. Verify the emitted imports, execute with only the permitted platform services, and exercise the browser route without a NaNVM binary.

Step 2 in progress: lower the numeric remainder used by the Collatz program.
