# Unreachable Statements

Statements after a `return`, a `throw` or a terminal control-flow statement are
kept: name, declaration and capture checks still apply to every written
statement. A computation that cannot execute is discarded.

See [bodies and guards](../../control-flow/guards/README.md) for the completion contract.
