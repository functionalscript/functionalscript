# N1: Current NaN-box inventory

Source snapshot: main 227c2fc656bffd2d77a6eb8ad764207c7bf624ec.
This is a source inventory, not a new ABI, exhaustive proof, or executed
runtime test. The historical nan-box-patterns.md table is not the current
runtime ABI: its reference kind assignments and literal families differ.

## Word families

Use unsigned 64-bit words; bit 63 is sign, 62..52 exponent, 51..48
reference kind nibble (only meaningful in the reference family).
Source: fjs/ir/runtime/box/module.f.js.

| Family | Recognition | Constructor image / caveat |
| --- | --- | --- |
| Number | exponent != 0x7ff OR (word & 0x7ff00000000000ff) == 0x7ff0000000000000 | finite words including signed zeros, both infinities, canonical NaN 0x7ff8000000000000; from_f64 canon |
| ShortBigInt | (word & 0x7ff0000000000001) == 0x7ff0000000000001 | sign and 51-bit magnitude, negative zero excluded by constructor |
| Dynamic reference | (word & 0xfff0000000000003) == 0x7ff0000000000002 | needs selected provider and live token |
| ShortString family | (word & 0x7ff0000000000003) == 0x7ff0000000000000 and (word & 0xc) != 0 | full patterns below |
| Static String | (word & 0xffffffff00000007) == 0xfff9000000000002 | aligned module-data address, valid data and lifetime required |
| False | 0x7ff0000000000010 | singleton |
| True | 0xfff0000000000010 | singleton |
| Undefined | 0x7ff0000000000020 | singleton |
| Null | 0x7ff0000000000030 | singleton |

Number recognition is broader than canonical Number construction:
0x7ff0000000000100 is a noncanonical NaN classified as Number.
0xfff0000000000001 is classified as ShortBigInt but decodes to zero;
shortBigintBits(0) emits the positive word. These are static examples,
not claims that checked programs can construct them.

## Short strings

Source: runtime/string/short.f.js patterns and pack; runtime/string/ir.f.js
fields and byTag; runtime/string/heap.f.js short and formOf.

| Tag | Mask | Value | Payload positions |
| --- | --- | --- | --- |
| empty | ffffffffffffffff | 7ff0000000000008 | none |
| s1x16 | ffffffffff0000ff | 7ff0000000000018 | 8 |
| s2x16 | ffffff00000000ff | 7ff0000000000028 | 8,24 |
| s3x16 | fff000000000000f | 7ff0000000000004 | 4,20,36 |
| s4x7 | fffffff0000000ff | 7ff0000000000048 | 8+7j |
| s5x7 | fffff800000000ff | 7ff0000000000058 | 8+7j |
| s6x7 | fffc0000000000ff | 7ff0000000000068 | 8+7j |
| s7x7 | fff0000000000007 | fff0000000000004 | 3+7j |
| s8x6 | fff000000000000f | 7ff000000000000c | 4+6j |

Hex masks and values are 64-bit. Positions are LSB offsets, j starts at
zero. UTF-16 fields are code units, not Unicode scalar values. The 7-bit
fields hold 0..127; 6-bit fields index the alphabet dollar, digits,
uppercase, underscore, lowercase. pack assumes appropriate unit inputs;
it is not a general raw integer validator. tagOf first checks the broad
family then full masks. 0x7ff000000000000c is a valid s8x6 word, whereas
0x7ff0000000000108 matches the broad family but no full pattern.
All nine patterns are decoded; v1EnabledTags for emit B and heapDefines
literal encoding are empty, s1x16, s2x16. emit A forces dynamic references.
Heap short constructor emits one/two units from branded CodeUnit leaves.
Do not equate decoder support with emission policy.

## Reference domains and selected providers

| Nibble | Domain | Logical kind |
| --- | --- | --- |
| 4 | host Ref | String (4) |
| 5 | host Ref | BigInt (5) |
| 6 | host Ref | Array (6) |
| 7 | host Ref | Object (7) |
| 8 | host Ref | Function (8) |
| 9 | IR Heap | String (4) |
| A | IR Heap | BigInt (5) |
| B | IR Heap | Array (6) |
| C | IR Heap | Object (7) |
| D | IR Heap | Function (8) |

Source: runtime/any/module.f.js nanvmKinds, stringNibbles, heapModules;
runtime/containers/module.f.js holdsOf; runtime/functions/module.f.js holds.
Plain and checked no-heap variants use host kinds only; withHeap adds 9;
withArrays adds A/B/C as well; withFunctions adds D. Checked variants
consult Ref.kind_ref for host and Heap.type_of for selected IR kinds.
Other nibble values are not supported by plain kind; checked host
behavior is a provider contract, not established here.

IR heap boxes have address bits 3..31, tag bits 32..47, bit 2 clear.
checkedBlockOf verifies shape and block kind, with Heap.type_of responsible
for tag/liveness. Static String has sign one, tag bits zero and bit 2
clear; its address refers to module data, not an owned heap block.
Host payload layout and actual handle allocation remain to audit; the
broad reference mask alone is not evidence of a live host handle.

## Classifier and operation distinctions

Any.kind tests in order: Number, bit 0, dynamic reference, bits 3:2,
static String (heap-aware only), scalarKind. The earlier branches imply
the exponent constraint for the later ones. scalarKind maps low tag
(bits 5:4) 1 to Boolean, 2 to Undefined, everything else to Null.
Thus 0x7ff0000000000040 falls through to Null although not its singleton.
A classifier on already valid Any is not a raw-word validator.
String.formOf tests short family first, then nibble 9, then host;
static strings share nibble 9 and checked() bypasses Heap.check for
the static mask. Short decoding uses full masks. Nibble-only helpers
have preconditions; do not export them as general membership tests.

Any.dup/drop use the dynamic reference test and selected IR nibble set
to dispatch Heap vs Ref; nonreferences pass through / need no drop.
Heap last drop releases held resources where applicable before free.
Static strings do not count. Any's declared copy variants are only
undefined/null/boolean/number, not the whole String or BigInt variant.
root_constant roots selected IR heap references, not all reference words.
same is reference identity, including kept host copies, not general
bit equality. These operations are distinct from kind classification.

## N2 questions and scope

Separate constructor image, conservative physical summary, classifier
domain and state-dependent resource validity. A raw bit partition cannot
prove token provenance or lifetime. Compare exact disjointness on valid
images, not classifier behavior on forged words. Number needs a union
of finite exponent ranges and canonical nonfinite singletons; a single
mask for Number is not enough. Determine whether reserved encodings are
truly unavailable across all supported hosts before calling them reserved.
Check signed carriers, full mask intersections, and completeness relative
to the chosen provider set. Do not assume historical literal families
are currently accepted.

N1 covers IR-side source, not Rust/JS host codecs, actual host payload
layout, every producer or all checker introduction paths. No executable
proofs or CI run. N2 must pin those sources and reconcile them before
claiming an exhaustive ABI partition. No changes to V1 or runtime code.
