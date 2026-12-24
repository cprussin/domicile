import { describe, expect, it, mock } from "bun:test";
import { DEFAULT_KEYBINDINGS } from "@domicile-desktop/manganese-window-management/keyboard/commands";
import { DisplayProvider } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TourCard } from "./TourCard";
import { lessonsFor } from "./tour";

const LESSONS = lessonsFor({ keybindings: DEFAULT_KEYBINDINGS });

const draw = (lesson: number) => {
  const onEnd = mock();
  const onNext = mock();
  render(
    <DisplayProvider
      source={{
        displays: [
          { name: "left", position: [0, 0], scale: 1, size: [1920, 1080] },
        ],
        onDisplays: () => () => undefined,
      }}
    >
      <TourCard
        at={lesson}
        launcher={["Super", "Space"]}
        lessons={LESSONS}
        onEnd={onEnd}
        onNext={onNext}
        screen="left"
      />
    </DisplayProvider>,
  );
  return { onEnd, onNext };
};

describe(TourCard, () => {
  it("shows what to press, and how far along it is", () => {
    draw(2);
    expect(
      screen.getByRole("heading", { name: "Put them side by side" }),
    ).toBeVisible();
    expect(
      [...document.querySelectorAll("kbd")].map((key) => key.textContent),
    ).toEqual(["Super", "B"]);
    expect(screen.getByRole("img", { name: "Step 3 of 6" })).toBeVisible();
  });

  it("goes on without the keys, or ends", async () => {
    const { onEnd, onNext } = draw(0);
    await userEvent.click(screen.getByRole("button", { name: "Skip this" }));
    expect(onNext).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "End the tour" }));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("says where to find the rest after the last", async () => {
    const { onEnd } = draw(LESSONS.length);
    expect(
      screen.getByRole("heading", { name: "It's all yours" }),
    ).toBeVisible();
    expect(screen.getByText(/^Super \+ Space opens anything/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("leaves the keyboard with the window it is over", () => {
    draw(0);
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    screen.getByRole("button", { name: "Skip this" }).dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });
});
