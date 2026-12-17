# Function Fallthrough

A function that reaches the end of its body returns `undefined`, as in JavaScript.
A terminal branch or an unconditional loop never reaches it, so the function needs
no fallback return there.

See [bodies and guards](../../control-flow/guards/README.md) for the completion contract.
