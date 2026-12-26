"""Compare generated compiler files, consistently renumbering local names per Rust function."""
from pathlib import Path
import re
import sys
import hashlib

tokens = re.compile(rb'"(?:[^"\\]|\\.)*"|\bfn\b|[{}]|\b(_b|_group_b|FUNCTION_|fjs_|_loop|ARRAY_|ITEM_|OBJECT_|LITERAL_)(\d+)(_\d+)?\b')

def normalize(data):
    shared = {}
    functions = [(-1, {})]
    depth = 0
    pending = False

    def rewrite(m):
        nonlocal depth, pending
        if m[0] == b"fn":
            pending = True
        elif m[0] == b"{":
            depth += 1
            if pending:
                functions.append((depth, {}))
                pending = False
        elif m[0] == b"}":
            if functions[-1][0] == depth:
                functions.pop()
            depth -= 1
        elif m[1]:
            scope = functions[-1][1] if m[1] in (b"_b", b"_group_b", b"_loop") else shared
            table = scope.setdefault(m[1], {})
            return m[1] + str(table.setdefault(m[2], len(table))).encode() + (m[3] or b"")
        return m[0]
    result = tokens.sub(rewrite, data)
    assert depth == 0 and len(functions) == 1
    return result

if __name__ == "__main__":
    for path in sys.argv[1:]:
        raw = Path(path).read_bytes()
        normal = normalize(raw)
        print(path, len(normal), hashlib.sha256(normal).hexdigest())
        if path == sys.argv[1]:
            ref = normal
        elif ref != normal:
            for i,(a,b) in enumerate(zip(ref.splitlines(),normal.splitlines())):
                if a!=b:
                    j=next((j for j,(u,v) in enumerate(zip(a,b)) if u!=v),min(len(a),len(b)))
                    print(i+1,j,a[max(0,j-48):j+77],b[max(0,j-48):j+77])
                    break
            raise SystemExit(1)
