import { describe, expect, it, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { GroupMenu } from "./GroupMenu";

const nothing = () => undefined;

describe("a group's tab's menu", () => {
  it("separates the group, closes it, or goes away", async () => {
    for (const [choose, prop] of [
      ["Separate into tabs", "onSeparate"],
      ["Close", "onClose"],
      [undefined, "onDismiss"],
    ] as const) {
      const chosen = mock(nothing);
      const { unmount } = render(
        <GroupMenu
          at={{ x: 10, y: 10 }}
          onClose={nothing}
          onDismiss={nothing}
          onSeparate={nothing}
          {...{ [prop]: chosen }}
        />,
      );
      await screen.findByRole("menu", { name: "Group" });

      if (choose === undefined) {
        await userEvent.keyboard("{Escape}");
      } else {
        await userEvent.click(screen.getByRole("menuitem", { name: choose }));
      }

      expect(chosen).toHaveBeenCalledTimes(1);
      unmount();
    }
  });
});
