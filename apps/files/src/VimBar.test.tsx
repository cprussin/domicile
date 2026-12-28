import { expect, it } from "bun:test";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Vim } from "./useVim";
import { LineKind, Mode } from "./useVim";
import { VimBar } from "./VimBar";

it("offers only ways to go on from what is typed now", async () => {
  const slow = Promise.withResolvers<readonly string[]>();
  const vim: Vim = {
    complete: (text) =>
      text === "cd /slow/" ? slow.promise : Promise.resolve([`${text}!`]),
    hints: [],
    history: [],
    keys: "",
    keysShown: false,
    line: LineKind.Command,
    matches: 0,
    mode: Mode.Normal,
    onFind: () => undefined,
    onKeysShown: () => undefined,
    onLine: () => undefined,
    press: () => false,
    said: undefined,
  };
  render(<VimBar vim={vim} />);
  const user = userEvent.setup();
  const line = screen.getByRole("textbox", { name: "Command" });
  await user.type(line, "cd /slow/");
  await user.type(line, "{Backspace}");
  await screen.findByText("cd /slow!");
  await act(async () => {
    slow.resolve(["cd /slow/a", "cd /slow/b"]);
    await slow.promise;
  });
  expect(screen.queryByText("cd /slow/a")).toBeNull();
  await user.keyboard("{Tab}");
  expect(line).toHaveValue("cd /slow!");
});
