## Defer the CLI home directory lookup until a command needs it

**Priority:** P3
**Status:** open

The Node adapter calls `os.homedir()` before command dispatch. As a result,
`deno run npm:functionalscript help` fails with a request for
`--allow-sys=homedir`, even though printing help only needs the command table.

Resolve the home directory only when a command uses it. Verify that
`deno run --no-prompt npm:functionalscript help` exits successfully and prints
stable help without a permission grant, and that home-dependent commands still
resolve the user's home directory when permitted. Then remove the flag from
the Deno help example in the CLI README.

One possible implementation is a `homedir` effect in `NodeOp`. Remove the
`home` field from the options passed to every command. A command that needs
the user's home directory requests the effect at the point of use. Its Node
handler calls `os.homedir()` and returns the path in the existing POSIX format.
