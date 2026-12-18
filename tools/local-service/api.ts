// tools/local-service/api.ts — face of `local`, the local service (docs/design.md 2.8). What run.ts is made of, so that
// tests start a Worker of their own.

export interface LocalOptions {
  /** The Wrangler config of the Worker to start, at its top level. run.ts gives the repository's wrangler.jsonc. */
  readonly wranglerConfig: string;
  /** Sets SWIMCOACH_TEST_CLOCK to TEST_CLOCK_ON of shared/contract.ts. Without it the Worker has no such setting. */
  readonly testClock: boolean;
}

export interface LocalService {
  /** The address the clients use: the stand-in for Access, on 127.0.0.1. */
  readonly url: string;
  /** A config file in cli.md 5's shape, with url and the stand-in's service token. */
  readonly config: string;
  /** Stops the Worker and the stand-in, and removes the config file. */
  close(): Promise<void>;
}

/** Resolves once the service answers. Creates the config's assets folder, empty, when it is absent. */
export { startLocalService } from "./service.ts";
