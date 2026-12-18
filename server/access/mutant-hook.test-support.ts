// Loaded with --import by mutants.test.ts into each run of check.test.ts: it serves a broken copy of check.ts in place
// of the file, so that the tests run where they are, with every import they and check.ts make resolved as usual.
//
// SWIMCOACH_MUTANT_URL names the module to replace, and SWIMCOACH_MUTANT_SOURCE holds its broken source. The part's
// code is checked with the Workers' types, not Node's, so the little of Node used here is typed here.
interface Loaded {
  readonly source?: unknown;
}
type NextLoad = (url: string, context: unknown) => Loaded;
interface NodeModule {
  registerHooks(hooks: { load(url: string, context: unknown, nextLoad: NextLoad): Loaded }): unknown;
}

const NODE_MODULE: string = "node:module";
const { env } = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;
const target = env.SWIMCOACH_MUTANT_URL;
const source = env.SWIMCOACH_MUTANT_SOURCE;

if (target !== undefined && source !== undefined) {
  const { registerHooks } = (await import(NODE_MODULE)) as NodeModule;
  registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);
      return url === target ? { ...loaded, source } : loaded;
    },
  });
}
