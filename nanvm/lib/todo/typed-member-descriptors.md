## Typed descriptors for known member calls

**Priority:** P2
**Status:** done

Generate one descriptor per allowed member name. Each occupied slot holds a
function pointer accepting the receiver's concrete VM type and borrowed
arguments. Object-owned values shadow the descriptor, including undefined.
Resolve inside the live optional chain, before forcing the arguments.

Compile the shared FunctionalScript member bodies into Rust entries and
retain the interpreter's receiver-binding API.
