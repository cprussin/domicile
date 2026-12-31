import { afterEach, describe, expect, it } from "bun:test";
import { createToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { act, cleanup, render, screen } from "@testing-library/react";
import { ShareNotices } from "./ShareNotices";
import { OnOneScreen, SCREEN } from "./screens/fixture";

afterEach(cleanup);

describe(ShareNotices, () => {
  it("says what a share shows, but not over the lock screen", () => {
    const manager = createToastManager();
    const { rerender } = render(
      <ShareNotices manager={manager} screen={SCREEN} shown />,
      { wrapper: OnOneScreen },
    );
    act(() => {
      manager.add({ title: "Zoom now sees Terminal" });
    });
    expect(screen.getByText("Zoom now sees Terminal")).toBeVisible();

    rerender(<ShareNotices manager={manager} screen={SCREEN} shown={false} />);

    expect(
      screen.queryByText("Zoom now sees Terminal"),
    ).not.toBeInTheDocument();
  });
});
