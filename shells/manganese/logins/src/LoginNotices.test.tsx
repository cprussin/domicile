import { afterEach, describe, expect, it } from "bun:test";
import {
  OnOneScreen,
  SCREEN,
} from "@domicile-desktop/manganese-window-management/screens/fixture";
import { createToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { act, cleanup, render, screen } from "@testing-library/react";

import { LoginNotices } from "./LoginNotices";

afterEach(cleanup);

describe(LoginNotices, () => {
  it("shows what became of a login, but not over the lock screen", () => {
    const manager = createToastManager();
    const { rerender } = render(
      <LoginNotices manager={manager} screen={SCREEN} shown />,
      { wrapper: OnOneScreen },
    );
    act(() => {
      manager.add({ title: "Login filled in" });
    });
    expect(screen.getByText("Login filled in")).toBeVisible();

    rerender(<LoginNotices manager={manager} screen={SCREEN} shown={false} />);

    expect(screen.queryByText("Login filled in")).not.toBeInTheDocument();
  });
});
