# Third-party notices

swimcoach's own code is under the [MIT License](LICENSE). The components below are not; each keeps its
own license, and the full text travels with the component.

## Inter typeface

- **Used for:** all text in the page. The page's build (`tools/build-page.ts`) copies the font file
  `third_party/inter/InterVariable-latin.woff2` to the built page's `fonts/`, and the Worker serves it.
- **Copyright:** Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)
- **License:** SIL Open Font License, Version 1.1. Full text:
  [`third_party/inter/LICENSE.txt`](third_party/inter/LICENSE.txt)
- **Version and changes:** v4.1, subset to Latin. Details in
  [`third_party/inter/README.md`](third_party/inter/README.md).

## jose

- **Used for:** verifying Cloudflare Access JWTs in the Worker (`server/access/check.ts`); bundled into
  the deployed Worker. The local service (`tools/local-service/access.ts`) also uses it to sign test
  tokens.
- **Copyright:** Copyright (c) 2018 Filip Skokan (https://github.com/panva/jose)
- **License:** MIT. Full text: [`third_party/jose/LICENSE.md`](third_party/jose/LICENSE.md), copied
  unchanged from the npm package.
- **Version and changes:** 6.3.1 from npm, unmodified. The version is pinned in `package.json`.

## Ajv

- **Used for:** checking API answers against the JSON schemas in `contract/schemas/`, in the API
  acceptance suite (`acceptance/api/schema.ts`) and in a unit test (`shared/report-rules.test.ts`). Not
  bundled into the Worker or the page.
- **Copyright:** Copyright (c) 2015-2021 Evgeny Poberezkin (https://github.com/ajv-validator/ajv)
- **License:** MIT. Full text: [`third_party/ajv/LICENSE`](third_party/ajv/LICENSE), copied unchanged
  from the npm package. Its own dependencies (`fast-deep-equal`, `fast-uri`, `json-schema-traverse`,
  `require-from-string`) install with it into `node_modules` and `acceptance/node_modules` and carry
  their own licenses there.
- **Version and changes:** 8.20.0 from npm, unmodified. The version is pinned in
  `acceptance/package.json` and in `package.json`.

## Playwright

- **Used for:** driving a browser (WebKit, or the installed Chrome) in the UI acceptance suite
  (`acceptance/ui/`). Not bundled into the Worker or the page.
- **Copyright:** Copyright (c) Microsoft Corporation. Portions Copyright 2017 Google Inc. (see the
  NOTICE file).
- **License:** Apache License 2.0. Full text: [`third_party/playwright/LICENSE`](third_party/playwright/LICENSE)
  and its NOTICE, [`third_party/playwright/NOTICE`](third_party/playwright/NOTICE), both copied from
  the npm packages `playwright` and `playwright-core` with the text unchanged; git stores them with
  LF line endings where the npm files have CRLF. Its dependency `playwright-core`
  and the browser builds it downloads (`npx --prefix acceptance playwright install webkit`) carry their
  own licenses.
- **Version and changes:** 1.65.1 from npm, unmodified. The version is pinned in
  `acceptance/package.json`.

## Commander

- **Used for:** parsing the swimcoach CLI's command line (`command/program.ts`). Terry chose it on
  2026-11-14 as the most used argparse equivalent for TypeScript. Not bundled into the Worker or the
  page.
- **Copyright:** Copyright (c) 2011 TJ Holowaychuk.
- **License:** MIT. Full text: [`third_party/commander/LICENSE`](third_party/commander/LICENSE),
  copied from the npm package `commander` with the text unchanged. It has no dependencies.
- **Version and changes:** 15.0.0 from npm, unmodified. The version is pinned in `package.json`.

## Preact

- **Used for:** drawing swimcoach 2.0's page. Its ES module files ship to the browser, unbundled, under
  `dist/page/js/vendor/` (2.0's `docs/design.md`, section 4.3). Not bundled into the Worker.
- **Copyright:** Copyright (c) 2015-present Jason Miller.
- **License:** MIT. Full text: [`third_party/preact/LICENSE`](third_party/preact/LICENSE), copied
  from the npm package `preact` with the text unchanged. It has no dependencies.
- **Version and changes:** 11.3.0 from npm, unmodified. The version is pinned in `package.json`.
