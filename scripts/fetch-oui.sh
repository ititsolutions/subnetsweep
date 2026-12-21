#!/bin/bash
# Fetches the IEEE MA-L / MA-M / MA-S registries and compacts them into one TSV embedded in the exe.
# Output: src-tauri/resources/oui/oui.tsv  (lines: HEXPREFIX<TAB>Vendor), prefixes 6, 7 or 9 hex chars.
set -e
mkdir -p "$(dirname "$0")/../src-tauri/resources/oui"
cd "$(dirname "$0")/../src-tauri/resources/oui"
curl -sfL -o oui.csv   "https://standards-oui.ieee.org/oui/oui.csv"
curl -sfL -o mam.csv   "https://standards-oui.ieee.org/oui28/mam.csv"
curl -sfL -o oui36.csv "https://standards-oui.ieee.org/oui36/oui36.csv"
for f in oui mam oui36; do echo "$f.csv $(wc -l < $f.csv) lines"; done
python3 - <<'EOF'
import csv, re
out = {}
def load(fn, n):
    with open(fn, newline='', encoding='utf-8', errors='replace') as fh:
        r = csv.reader(fh); next(r)
        for row in r:
            if len(row) < 3: continue
            pfx = row[1].strip().upper()[:n]
            name = re.sub(r'\s+', ' ', row[2].strip())
            if len(pfx) == n and name: out[pfx] = name[:60]
load('oui.csv', 6); load('mam.csv', 7); load('oui36.csv', 9)
with open('oui.tsv', 'w', encoding='utf-8', newline='\n') as fh:
    for k in sorted(out): fh.write(f"{k}\t{out[k]}\n")
print("oui.tsv entries:", len(out))
EOF
rm -f oui.csv mam.csv oui36.csv
ls -la oui.tsv
grep -E '^(B827EB|00155D|CC40D0|5C5C63|289529)' oui.tsv | head
