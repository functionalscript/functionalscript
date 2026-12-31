"""Check raw equality first, then compare Node and native generated names."""
import csv
import hashlib
from pathlib import Path
import re
from statistics import median
import sys

root = Path("compiler")
case = sys.argv[1]
reference = root / ("compiler.rs" if case == "self" else "path.rs")
# Only renumber compiler-generated identifiers. Preserve quoted Rust strings,
# the identifier prefix and all repeated uses of the same numeric suffix.
names = re.compile(rb'"(?:[^"\\]|\\.)*"|\b(_b|FUNCTION_|fjs_|_loop|ARRAY_|ITEM_|OBJECT_|LITERAL_)(\d+)\b')


def normalize(data):
    numbers = {}

    def rewrite(match):
        if match[1] is None:
            return match[0]
        table = numbers.setdefault(match[1], {})
        return match[1] + str(table.setdefault(match[2], len(table))).encode()

    return names.sub(rewrite, data)


with (root / f"{case}.csv").open() as file:
    rows = list(csv.DictReader(file))
if not rows:
    raise ValueError("no samples")
native = (root / f"{case}-1-128.rs").read_bytes()
for row in rows:
    output = root / f"{case}-{row['pair']}-{row['bits']}.rs"
    if output.read_bytes() != native or row["sha256"] != hashlib.sha256(native).hexdigest():
        raise ValueError(f"inconsistent native output in {output}")
print(f"{len(rows)} identical native outputs, {len(native)} bytes")
node = reference.read_bytes()
if node == native:
    print("identical to Node")
elif normalize(node) == normalize(native):
    print("matches Node after generated identifier renumbering")
else:
    raise ValueError("additional differences from Node")
for metric in ["elapsed_s", "peak_kib"]:
    samples = {
        bits: {int(r["pair"]): float(r[metric]) for r in rows if r["bits"] == bits}
        for bits in ("128", "64")
    }
    a, b = samples.values()
    if a.keys() != b.keys():
        raise ValueError("unpaired runs")
    print(metric, median(a.values()), median(b.values()),
          f"change {median(b[i]/a[i] for i in a)-1:+.2%}")
