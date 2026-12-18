# Local service

RFC 2119 keywords; the capitals are load-bearing.

Runs this repository's Worker on this machine, behind a stand-in for Cloudflare Access, so that the suites in
[`acceptance/`](../../acceptance/) and the command can talk to it without a deployment, a credential or a network.
[`docs/design.md`](../../docs/design.md) section 2.8 is its design; it is the part `local`, localswim #0125.

## Run

It needs Node 26 and `npm ci`. From the repository's root:

```sh
# Run one command on the service, then stop it. "--config <file>" is added at the command's end.
node tools/local-service/run.ts [--test-clock] -- <command> [arguments]

# Or keep the service up until Ctrl+C or SIGTERM.
node tools/local-service/run.ts [--test-clock]
```

- **Its command line, words and statuses MUST be 1.0's**, as running 1.0 shows them; `run.test.ts` pins each.
  `--test-clock` is read wherever it stands, and every other argument is the command, so `--` MAY be left out; a `--`
  itself is dropped, and a bare `--` is no command.
- **With a command,** the exit status is the command's own. Scripts and CI SHOULD use this form: there is nothing to
  wait for and nothing to stop. A command that cannot be started ends `run.ts` with `The command did not run: ` and
  the system's words, and status 1; so does a command a signal ends, with no words. SIGINT or SIGTERM sent to `run.ts`
  sends the command SIGTERM, as 1.0 does, and once the command has ended `run.ts` exits 130 or 143, whatever the
  command's own status.
- **Without one,** it prints one line once the service answers, `Ready. Config file: <path>`, and nothing else. A
  script MAY wait for that line, and stops the service with SIGTERM (exit status 143) or SIGINT (130). SIGKILL MUST NOT
  be used: it leaves `workerd` and the config file behind.
- **The config file** has the command's shape ([`contract/cli.md`](../../contract/cli.md) section 5), with a service
  token made for that start. It is written with 1.0's mode, `0664` less the umask, in a folder of its own under the
  system's temporary folder that only its owner opens, and is removed when the service stops.
- **`--test-clock`** turns the test clock on ([`contract/api.md`](../../contract/api.md) section 9). It is off
  otherwise, as in production, whatever the shell, `CLOUDFLARE_ENV`, a `.dev.vars` file or a `.env` file says.
- **A Worker that does not bundle or start** ends `run.ts` with `The local service did not start:` and Wrangler's
  words on standard error, and exit status 1. Arguments it cannot read end it with its usage line, then
  `The arguments cannot be read: ` and Node's words, and status 1.

Each start is a new, empty board. `run.ts` starts the repository's [`wrangler.jsonc`](../../wrangler.jsonc) at its top
level, which is production's, and makes its assets folder, `dist/page`, empty, when it is absent, so that the service
starts before the page is built.

## What is real, and what stands in

| Part | Here |
| --- | --- |
| The Worker and its Durable Object | This repository's, bundled by Wrangler and run in `workerd` with the settings of `wrangler.jsonc`'s top level |
| The Worker's own check of the assertion | Real: it is the Worker's code. Only the team domain, the AUD tag and the signing key are made up |
| Cloudflare Access | A proxy on 127.0.0.1. No service token gets a redirect to the team's login page, a wrong one gets `403`, and the right one gets a signed RS256 assertion in `Cf-Access-Jwt-Assertion`, which replaces any the client sent |
| The team's published keys | Answered inside the process, through Wrangler's hook for the Worker's outbound requests. Any other request the Worker makes gets `502` |

- **The Worker gets no setting production lacks**, but `SWIMCOACH_TEST_CLOCK` set to `on` when asked, and the stand-in
  team's domain (`local-service.invalid`) and AUD tag in place of the real ones. `CLOUDFLARE_ENV`, `.dev.vars`,
  `.env` files and the shell's variables are kept out while the Worker starts, and `service.ts` then checks the
  settings Wrangler resolved; a start whose settings differ fails. Each of these defenses has a test that fails
  without it.
- **The service token's two headers MUST NOT reach the Worker**; the proxy drops them.
- Every listener is on 127.0.0.1: the proxy's, Wrangler's and `workerd`'s, which a test reads from the sockets
  themselves. Wrangler's telemetry is off, and nothing is persisted.
- It shows nothing about Cloudflare itself: the real Access policies, the network and the deployed settings are
  proven only against a deployment.

## The files

| File | What it is |
| --- | --- |
| [`api.ts`](api.ts) | The part's face, frozen in the design: `startLocalService`, which tests use to start a Worker of their own |
| [`service.ts`](service.ts) | `startLocalService`: Wrangler's local runtime, the settings, the outbound hook, the config file |
| [`access.ts`](access.ts) | The stand-in for Access: the made-up team, its keys and assertions, and the proxy |
| [`run.ts`](run.ts) | The command line above |
| [`stand-in/`](stand-in/) | A Worker that answers with what reached it, with a Wrangler config shaped like the repository's |
| `*.test.ts` | The part's own tests, which start the stand-in Worker through the service |

**The tests use the stand-in Worker, not 2.0's.** 2.0's Worker is written in turn 3, and T03-S01 proves it through
this service with the API suite.

## For the suites

`acceptance/` MUST NOT import this folder or depend on how it works: the suites take a config file and nothing else.
