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
| 2 | [`baseline/allowed/02-fixtures-readme-points-at-formulas.patch`](baseline/allowed/02-fixtures-readme-points-at-formulas.patch) | `contract/fixtures/README.md`: the places that say where a value is defined point at `api.md` 6.3's formulas, or at 6.2 for `stalled`, instead of the prototype's `trend_of()`, `progress()`, `chance_to_finish()`, `lane_sig()` and page lines. Both tables' column "Prototype source" becomes "Defined by". Wording only. The record of how the generator made the fixtures from the prototype is unchanged, because it is still true | The prototype stays behind, so a pointer to it points at nothing. The architect, 2026-12-17, on pull request 1 |
| 3 | [`baseline/allowed/03-state-schema-points-at-formulas.patch`](baseline/allowed/03-state-schema-points-at-formulas.patch) | `contract/schemas/state.schema.json`: the `description` of `trend` names `api.md` 6.3's formulas instead of the prototype's `trend_of()`. Every other byte of the schema is 1.0's | The same as 2 |
| 4 | [`baseline/allowed/04-notices-add-preact.patch`](baseline/allowed/04-notices-add-preact.patch) | `THIRD-PARTY-NOTICES.md` gains a section for Preact, after 1.0's sections, which are unchanged. Its license is in `third_party/preact/LICENSE` | 2.0's page ships Preact to the browser, and 1.0's has no Preact. The architect, 2026-12-17, on pull request 3 |
| 5 | [`baseline/allowed/05-notices-match-2.0.patch`](baseline/allowed/05-notices-match-2.0.patch) | `THIRD-PARTY-NOTICES.md` names 2.0's paths where 1.0's named its own: the files that use each component, and `package.json` where 1.0 pinned Commander in `cli/package.json`. jose is 6.3.1, the version `package.json` pins. Ajv is also pinned in `package.json` and used by a unit test. The Inter typeface is served as a file rather than embedded. The license texts it links, under `third_party/jose/`, `ajv/`, `playwright/` and `commander/`, are in this repository, copied from the npm packages at the pinned versions; each is byte for byte 1.0's copy (Playwright's LICENSE with LF line endings, as the notice says). No component and no license changes | The notices are a legal notice, and they MUST match what 2.0 ships (epic #0115's comment of 2026-12-17). 1.0's `docs/planning/2.0-questions.md`, item 28.1, and the architect, 2026-12-18, on localswim #0151 |

```text allowed-differences
baseline/allowed/01-api-math-as-formulas.patch
baseline/allowed/02-fixtures-readme-points-at-formulas.patch
baseline/allowed/03-state-schema-points-at-formulas.patch
baseline/allowed/04-notices-add-preact.patch
baseline/allowed/05-notices-match-2.0.patch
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
