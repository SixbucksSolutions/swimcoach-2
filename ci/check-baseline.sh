#!/usr/bin/env bash
# Compares every path 2.0 copied from 1.0 with 1.0 at the baseline commit, and checks that none of 1.0's source and
# none of 1.0's history is in this repository. BASELINE.md holds the commit, the paths and the allowed differences;
# this script reads them from there. Exit 0 means only the allowed differences were found; exit 1 means anything else.
#
# Usage: ci/check-baseline.sh [<1.0 repository URL>]
# The default is SWIMCOACH_1_0_REPO, or else 1.0's public repository on GitHub.
#
# It compares git's trees at HEAD (each file's mode, type and object id), never the working tree and never an
# archive, so neither an installed node_modules/ nor a .gitattributes line can hide a difference. It needs this
# repository's full history. It reads 1.0 only by git: names and object ids of 1.0's source, never their contents.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
source_repo=${1:-${SWIMCOACH_1_0_REPO:-https://github.com/SixbucksSolutions/swimcoach.git}}
readme_section='## Agents Directed To Post Updates'

# The fenced block whose info string is "text <name>" in BASELINE.md, without blank lines.
block() {
  git -C "$here" cat-file blob HEAD:BASELINE.md | awk -v want="$1" '
    $0 == "```text " want { inside = 1; next }
    inside && $0 == "```" { exit }
    inside && NF { print }'
}

baseline=$(block baseline-commit)
paths=$(block baseline-paths)
excludes=$(block baseline-excludes)
forbidden=$(block forbidden-paths)
mapfile -t patches < <(block allowed-differences)
if [[ ! $baseline =~ ^[0-9a-f]{40}$ || -z $paths || -z $forbidden ]]; then
  echo "BASELINE.md does not name a full commit id, the copied paths and 1.0's forbidden paths" >&2
  exit 1
fi
if [[ $(git -C "$here" rev-parse --is-shallow-repository) == true ]]; then
  echo "This checkout is shallow, so 1.0's history cannot be looked for in it. Fetch the full history first" >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# 1.0 at the baseline, with its files.
one="$work/one.git"
git init -q --bare "$one"
git -C "$one" fetch -q --depth 1 "$source_repo" "$baseline"
# 1.0's whole history up to the baseline, commits only.
hist="$work/hist.git"
git init -q --bare "$hist"
git -C "$hist" remote add origin "$source_repo"
git -C "$hist" fetch -q --filter=tree:0 origin "$baseline"

# Prints "mode type id<TAB>path" for every entry of a tree that lies under the copied paths and not the excluded ones.
under() {
  awk -F'\t' -v keep="$1" -v drop="$2" '
    BEGIN { nk = split(keep, k, "\n"); nd = split(drop, d, "\n") }
    function in_list(p, list, n,   i) {
      for (i = 1; i <= n; i++) if (p == list[i] || index(p, list[i] "/") == 1) return 1
      return 0
    }
    in_list($2, k, nk) && !in_list($2, d, nd)'
}
copied() { git -C "$1" ls-tree -r --full-tree "$2" | under "$paths" "$excludes"; }

# The README section from its heading to the next "## " heading, without trailing blank lines.
section() {
  awk -v want="$readme_section" '
    $0 == want { inside = 1 }
    inside && /^## / && $0 != want { exit }
    inside { print }' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'
}

status=0
echo "Baseline: 1.0 at $baseline"
copied "$one" "$baseline" > "$work/baseline.list"
copied "$here" HEAD > "$work/ours.list"
echo "Copied files at the baseline: $(wc -l < "$work/baseline.list"), plus README.md's section \"${readme_section#\#\# }\""

# Anything under an excluded path is an error, even though the comparison leaves those paths out.
git -C "$here" ls-tree -r --full-tree --name-only HEAD |
  awk -v drop="$excludes" 'BEGIN { n = split(drop, d, "\n") }
    { for (i = 1; i <= n; i++) if ($0 == d[i] || index($0, d[i] "/") == 1) print }' > "$work/excluded.found"
if [[ -s $work/excluded.found ]]; then
  echo "Excluded paths: FAILED. These MUST NOT be in this repository:"
  sed 's/^/  /' "$work/excluded.found"
  status=1
fi

echo
echo "Every difference from 1.0 at the baseline (mode, type or content):"
diff "$work/baseline.list" "$work/ours.list" | awk -F'\t' '/^[<>]/ { print $2 }' | sort -u | sed 's/^/  /' || true

# 1.0's tree at the baseline with the allowed patches applied, in an index of its own.
export GIT_INDEX_FILE="$work/index"
git -C "$one" read-tree "$baseline"
for p in "${patches[@]}"; do
  if ! git -C "$one" apply --cached --whitespace=nowarn "$here/$p"; then
    echo "Allowed difference $p does not apply to 1.0 at the baseline" >&2
    status=1
  fi
done
allowed_tree=$(git -C "$one" write-tree)
unset GIT_INDEX_FILE
copied "$one" "$allowed_tree" > "$work/allowed.list"
echo
echo "Allowed differences, from BASELINE.md: ${#patches[@]}"
for p in "${patches[@]}"; do echo "  $p"; done
echo
git -C "$one" cat-file blob "$baseline:README.md" | section > "$work/readme.expected"
git -C "$here" cat-file blob HEAD:README.md | section > "$work/readme.ours"
if [[ ! -s $work/readme.ours ]]; then
  echo "README.md has no section \"$readme_section\"" >&2
  status=1
fi
tree_diff=0
diff "$work/allowed.list" "$work/ours.list" > "$work/unlisted.diff" || tree_diff=1
readme_diff=0
diff "$work/readme.expected" "$work/readme.ours" > "$work/readme.diff" || readme_diff=1
if [[ $tree_diff -eq 0 && $readme_diff -eq 0 ]]; then
  echo "Comparison: every copied path is 1.0's, mode and content, but for the allowed differences"
else
  echo "Comparison: FAILED. A difference not on BASELINE.md's list (mode, type, object id, path):"
  sed 's/^/  /' "$work/unlisted.diff"
  # For a file on both sides whose content differs, show how.
  awk -F'\t' '
    /^[<>] / { split(substr($1, 3), a, " "); if (substr($1, 1, 1) == "<") t[$2] = a[3]; else o[$2] = a[3] }
    END { for (p in t) if ((p in o) && t[p] != o[p]) print p "\t" t[p] "\t" o[p] }' "$work/unlisted.diff" |
    while IFS=$'\t' read -r path theirs ours; do
      echo "  $path:"
      diff <(git -C "$one" cat-file blob "$theirs") <(git -C "$here" cat-file blob "$ours") | sed 's/^/    /' || true
    done
  if [[ $readme_diff -ne 0 ]]; then
    echo "  README.md's section \"${readme_section#\#\# }\":"
    sed 's/^/    /' "$work/readme.diff"
  fi
  status=1
fi

# No file of 1.0's source may be here, by any name, at any commit: compare object ids, never contents.
echo
empty_blob=$(git hash-object -t blob /dev/null)
mapfile -t forbidden_list <<< "$forbidden"
git -C "$one" ls-tree -r "$baseline" -- "${forbidden_list[@]}" | awk '$2 == "blob" { print $3 }' | sort -u \
  > "$work/forbidden.ids"
git -C "$here" rev-list --objects --all |
  git -C "$here" cat-file --batch-check='%(objecttype) %(objectname) %(rest)' |
  awk '$1 == "blob" { print $2 "\t" $3 }' | sort -u > "$work/ours.blobs"
matches=$(awk -F'\t' -v e="$empty_blob" 'NR == FNR { bad[$1] = 1; next } ($1 in bad) && $1 != e { print "  " $2 }' \
  "$work/forbidden.ids" "$work/ours.blobs")
echo "1.0's forbidden paths at the baseline: $(wc -l < "$work/forbidden.ids") files"
if [[ -n $matches ]]; then
  echo "Clean room: FAILED. These files, at some commit here, are byte for byte files of 1.0's forbidden paths:"
  echo "$matches"
  status=1
else
  echo "Clean room: none of them is in this repository, at any commit"
fi

# No commit of 1.0 may be here. Every history of 1.0 holds its root commits.
mapfile -t ones < <(git -C "$hist" rev-list --max-parents=0 "$baseline")
ones+=("$baseline")
found=
for c in "${ones[@]}"; do
  if git -C "$here" cat-file -e "$c^{commit}" 2>/dev/null; then found+=" $c"; fi
done
if [[ -n $found ]]; then
  echo "Clean room: FAILED. These commits of 1.0 are in this repository's history:$found"
  status=1
else
  echo "Clean room: none of 1.0's root commits and not the baseline is in this repository's history:${ones[*]/#/ }"
fi
exit $status
