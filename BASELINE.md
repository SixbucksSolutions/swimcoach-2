# What 2.0 copied from 1.0, and how it may differ

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 for localswim #0116**, the first card of 2.0's plan,
> [`docs/planning/2.0-plan.md`](https://github.com/SixbucksSolutions/swimcoach/blob/main/docs/planning/2.0-plan.md) in
> 1.0's repository. 2.0 is a strict drop-in for 1.0, so the contract, the suites, the design and the documents below are
> its requirements, copied from 1.0 and not changed.

[`ci/check-baseline.sh`](ci/check-baseline.sh) reads the blocks of this file, and CI runs it on every pull request and
every push to `main`. It fails on any difference from 1.0 at the baseline that is not on the list below, and on any
file of 1.0's source found here. Run it by hand with `ci/check-baseline.sh`.

## The baseline

The commit of 1.0's `main` everything was copied from, with `git archive`, on 2026-12-17:

```text baseline-commit
9c1e073b7036412ebd67045d96de3d60d639306d
```

## What was copied

Each of these paths is 1.0's, file for file, at the baseline:

```text baseline-paths
contract
acceptance
design/v1-reference
design/logo
docs/qualification/renders
third_party/inter
THIRD-PARTY-NOTICES.md
docs/concept.md
docs/brand.md
docs/agents/swimcoach-reporting.md
```

Except these, which MUST NOT be copied. `contract/tools/` is 1.0's code, and `acceptance/node_modules/` is installed,
not written:

```text baseline-excludes
contract/tools
acceptance/node_modules
```

Also copied: the section "Agents Directed To Post Updates" of 1.0's `README.md`, as the same section of this
repository's [`README.md`](README.md). Agents read it by that name, so it MUST stay word for word 1.0's.

## The allowed differences

**A copied path MUST NOT differ from 1.0 at the baseline, except by a patch on this list.** Each patch is applied, in
order, to 1.0's copy, and the result MUST be this repository's copy byte for byte. A new entry MUST NOT be added
without the architect's word, and MUST NOT change what 1.0 does.

| # | Patch | What it changes | Why |
| --- | --- | --- | --- |
| 1 | [`baseline/allowed/01-api-math-as-formulas.patch`](baseline/allowed/01-api-math-as-formulas.patch) | `contract/api.md` writes the metric math as formulas, in section 6.3 and in the paragraph before section 1, instead of sending the reader to 1.0's prototype. No value changes | The prototype stays behind in 1.0's repository. The formulas are `docs/concept.md` section 4 with `api.md` 4.4 and 6.3, plus three things only 1.0's behavior said: the tickets landed lately are never below 0, the chance is 0 when the look-back used no clock, and `trend.minutes` rounds an exact half minute to the even minute. They reproduce all 39 golden fixtures. 1.0's `docs/planning/2.0-questions.md`, items 4 and 5 |

```text allowed-differences
baseline/allowed/01-api-math-as-formulas.patch
```

## 1.0's source, which MUST NOT be here

These paths of 1.0 are its source, its ancestors and the review of its code (2.0's clean room, `AGENTS.md`). No file
of this repository MAY be byte for byte one of their files at the baseline, whatever its name. The check compares
git's object ids and never reads the files:

```text forbidden-paths
src
public
cli
test
bin
scripts
tools
mocks
reference
contract/tools
docs/qualification/code-review-1.0.md
```

## When 1.0 changes

**A change to what 1.0 does MUST be carried into both repositories** (1.0's `docs/vision-2.0.md`, section 6). To take
one in, copy the changed paths again from 1.0 with `git archive`, move the baseline commit above to that commit, and
make every patch on the list apply to it. The comparison then shows that nothing else moved.
