#!/usr/bin/env bash
# Compares every path 2.0 copied from 1.0 with 1.0 at the baseline commit, and checks that no file of 1.0's source
# is in this repository. BASELINE.md holds the commit, the paths and the allowed differences; this script reads them
# from there. Exit 0 means only the allowed differences were found; exit 1 means anything else.
#
# Usage: ci/check-baseline.sh [<1.0 repository URL or path>]
# The default is SWIMCOACH_1_0_REPO, or else 1.0's public repository on GitHub.
#
# It compares what is committed at HEAD, never the working tree, so an installed node_modules/ does not count.
# It reads 1.0 only by git: names and object ids of 1.0's source, never their contents.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
source_repo=${1:-${SWIMCOACH_1_0_REPO:-https://github.com/SixbucksSolutions/swimcoach.git}}
readme_section='## Agents Directed To Post Updates'

# The fenced block whose info string is "text <name>" in BASELINE.md, without blank lines.
block() {
  git -C "$here" show HEAD:BASELINE.md | awk -v want="$1" '
    $0 == "```text " want { inside = 1; next }
    inside && $0 == "```" { exit }
    inside && NF { print }'
}

baseline=$(block baseline-commit)
mapfile -t paths < <(block baseline-paths)
mapfile -t excludes < <(block baseline-excludes)
mapfile -t forbidden < <(block forbidden-paths)
mapfile -t patches < <(block allowed-differences)
if [[ ! $baseline =~ ^[0-9a-f]{40}$ || ${#paths[@]} -eq 0 || ${#forbidden[@]} -eq 0 ]]; then
  echo "BASELINE.md does not name a full commit id, the copied paths and 1.0's forbidden paths" >&2
  exit 1
fi
pathspec=("${paths[@]}")
for x in "${excludes[@]}"; do pathspec+=(":(exclude)$x"); done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
one="$work/one.git"
git init -q --bare "$one"
git -C "$one" fetch -q --depth 1 "$source_repo" "$baseline"

# The README section from its heading to the next "## " heading, without trailing blank lines.
section() {
  awk -v want="$readme_section" '
    $0 == want { inside = 1 }
    inside && /^## / && $0 != want { exit }
    inside { print }' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'
}

echo "Baseline: 1.0 at $baseline"
mkdir "$work/expected" "$work/actual"
git -C "$one" archive "$baseline" -- "${pathspec[@]}" | tar -x -C "$work/expected"
git -C "$one" show "$baseline:README.md" | section > "$work/expected/README.agents-section.md"
git -C "$here" archive HEAD -- "${pathspec[@]}" | tar -x -C "$work/actual"
git -C "$here" show HEAD:README.md | section > "$work/actual/README.agents-section.md"
if [[ ! -s $work/actual/README.agents-section.md ]]; then
  echo "README.md has no section \"$readme_section\"" >&2
  exit 1
fi

files=$(find "$work/expected" -type f ! -name README.agents-section.md | wc -l)
echo "Copied files at the baseline: $files, plus README.md's section \"${readme_section#\#\# }\""
echo
echo "Every difference from 1.0 at the baseline (diff --brief):"
(cd "$work" && diff -r --brief expected actual) | sed 's/^/  /' || true

status=0
cp -R "$work/expected" "$work/allowed"
for p in "${patches[@]}"; do
  if ! (cd "$work/allowed" && git apply --whitespace=nowarn "$here/$p"); then
    echo "Allowed difference $p does not apply to 1.0 at the baseline" >&2
    status=1
  fi
done
echo
echo "Allowed differences, from BASELINE.md: ${#patches[@]}"
for p in "${patches[@]}"; do echo "  $p"; done
echo
if (cd "$work" && diff -r allowed actual) > "$work/unlisted.diff"; then
  echo "Comparison: every copied path is 1.0's, but for the allowed differences"
else
  echo "Comparison: FAILED. A difference not on BASELINE.md's list:"
  cat "$work/unlisted.diff"
  status=1
fi

# No file of 1.0's source may be here, by any name: compare object ids, never contents.
echo
empty_blob=$(git hash-object -t blob /dev/null)
git -C "$one" ls-tree -r "$baseline" -- "${forbidden[@]}" | awk '$2 == "blob" { print $3 }' | sort -u > "$work/forbidden.ids"
git -C "$here" ls-tree -r HEAD | awk '$2 == "blob" { print $3 "\t" $4 }' | sort > "$work/ours"
matches=$(awk -F'\t' 'NR == FNR { bad[$1] = 1; next } ($1 in bad) && $1 != e { print "  " $2 }' \
  e="$empty_blob" "$work/forbidden.ids" "$work/ours")
echo "1.0's forbidden paths at the baseline: $(wc -l < "$work/forbidden.ids") files"
if [[ -n $matches ]]; then
  echo "Clean room: FAILED. These files are byte for byte files of 1.0's forbidden paths:"
  echo "$matches"
  status=1
else
  echo "Clean room: none of them is in this repository at HEAD"
fi
if git -C "$here" cat-file -e "$baseline^{commit}" 2>/dev/null; then
  echo "Clean room: FAILED. 1.0's commit $baseline is in this repository's history"
  status=1
else
  echo "Clean room: 1.0's commit $baseline is not in this repository's history"
fi
exit $status
