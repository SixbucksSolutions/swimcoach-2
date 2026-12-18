// A node:test reporter for mutants.test.ts: it counts the tests that passed and failed from node:test's own events,
// and writes the two counts as one line of JSON, so that nothing reads a reporter's words.
interface TestEvent {
  readonly type: string;
  readonly data?: { readonly details?: { readonly type?: string } };
}

export default async function* counts(events: AsyncIterable<TestEvent>): AsyncGenerator<string> {
  let passed = 0;
  let failed = 0;
  for await (const event of events) {
    const isTest = event.data?.details?.type === "test";
    if (event.type === "test:pass" && isTest) {
      passed += 1;
    } else if (event.type === "test:fail" && isTest) {
      failed += 1;
    }
  }
  yield `${JSON.stringify({ passed, failed })}\n`;
}
