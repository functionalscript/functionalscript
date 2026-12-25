# Function Text

**Adopted:** in FunctionalScript VM execution, the default string representation
of a function is source reconstructed from its associated EDAG, not the original
source text. Original comments, formatting and identifier spellings need not
survive. This applies to `String(f)` and every admitted indirect conversion
that reaches the same default function representation, including conversions
inside complete instruction patterns. It applies to exported functions too.

Running source directly on a JavaScript engine retains that host's function
representation. Its text can differ from the FunctionalScript VM's, including
when a JavaScript consumer reflects on an exported function. The
ordinary runtime callables produced by runtime compilation are the same case:
they expose their host's function text after EDAG reflection has been erased.
Differences caused by using that text as a key, comparing it or branching on it are
consequences of this exception, not a blanket waiver for unrelated results.
Non-function conversion, other admitted function observations and source
syntax retain their existing contracts. The exception alone admits no new
syntax or API.

Function text renders code with captures represented by external slot names
in signature order, including unused slots. It does not serialize captured
values or instantiate their frames. Instances of the same function template
have the same text even when their captures differ. The compiler's canonical
spelling is deterministic.
