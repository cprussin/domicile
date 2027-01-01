import { expect, mock, test } from "bun:test";

import { DISCORD, MATRIX } from "../page/community";
import { chatMenu } from "./chat-menu";

test("opens each chat", () => {
  const open = mock((_url: string) => undefined);

  for (const { run } of chatMenu(open).groups.flat()) {
    run();
  }

  expect(open.mock.calls).toEqual([[MATRIX], [DISCORD]]);
});
