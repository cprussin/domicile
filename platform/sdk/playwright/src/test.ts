import { test as base } from "@playwright/test";
import type { Desk, DeskOptions } from "./desk.ts";
import { connectDesk } from "./desk.ts";

export { expect } from "@playwright/test";

/**
 * Playwright's `test` on the desktop it runs on:
 *
 * - `desk` is the desktop, connected once per worker.
 * - `page` is a browser window opened for the test and closed after it.
 * - `context` is the desktop's browser. `browser` is still the test's own.
 * - `deskOptions` is what `connectDesk` takes, set with `test.use` or in the
 *   config's `use`.
 */
export const test = base.extend<
  object,
  { desk: Desk; deskOptions: DeskOptions }
>({
  context: async ({ desk }, use) => {
    await use(desk.context);
  },
  desk: [
    async ({ deskOptions }, use) => {
      const desk = await connectDesk(deskOptions);
      await use(desk);
      await desk.close();
    },
    { scope: "worker" },
  ],
  deskOptions: [{}, { option: true, scope: "worker" }],
  page: async ({ context }, use) => {
    const page = await context.newPage();
    await use(page);
    await page.close();
  },
});
