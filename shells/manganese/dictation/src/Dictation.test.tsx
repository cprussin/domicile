import { describe, expect, it } from "bun:test";
import { DisplayProvider } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Dictation as Dictating } from "./create-dictation";
import { Dictation } from "./Dictation";
import { DictationState, KeptBecause } from "./state";

/** Draws dictation in `state`, and records what its buttons ask for. */
const drawn = (state: DictationState) => {
  const asked: string[] = [];
  const listeners = new Set<() => void>();
  const at = { state };
  const ask = (what: string) => () => {
    asked.push(what);
  };
  const dictation: Dictating = {
    cancel: ask("cancel"),
    dismiss: ask("dismiss"),
    download: ask("download"),
    focus: () => undefined,
    press: () => undefined,
    release: () => undefined,
    state: () => at.state,
    stopDownload: ask("stop download"),
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
  render(
    <DisplayProvider
      source={{ displays: undefined, onDisplays: () => () => undefined }}
    >
      <Dictation dictation={dictation} screen="DP-1" />
    </DisplayProvider>,
  );
  return {
    asked,
    enter: (next: DictationState) => {
      act(() => {
        at.state = next;
        for (const onChange of listeners) {
          onChange();
        }
      });
    },
  };
};

const press = (name: string) =>
  userEvent.setup().click(screen.getByRole("button", { name }));

describe(Dictation, () => {
  it("says the microphone is on only while it is", async () => {
    const { asked, enter } = drawn(DictationState.Idle());
    expect(screen.queryByRole("region")).toBeNull();
    enter(DictationState.Listening(Date.now(), [0.5], ""));
    expect(screen.getByRole("status")).toHaveTextContent("Listening");
    expect(screen.getByRole("timer")).toHaveTextContent("0:00");
    enter(DictationState.Writing(""));
    expect(screen.getByRole("status")).toHaveTextContent("Writing");
    expect(screen.getByText("Microphone off")).toBeInTheDocument();
    await press("Cancel");
    expect(asked).toEqual(["cancel"]);
  });

  it("shows words the window can't, until they are typed", () => {
    const { enter } = drawn(DictationState.Listening(Date.now(), [], "We"));
    expect(screen.getByRole("region")).toHaveTextContent("We");
    // Read out at each change, they would talk over the user.
    expect(screen.getByRole("status")).toHaveTextContent(/^Listening$/u);
    enter(DictationState.Writing("We go."));
    expect(screen.getByRole("region")).toHaveTextContent("We go.");
  });

  it("tells a screen reader what it is doing, from a place there before", () => {
    const { enter } = drawn(DictationState.Idle());
    const said = screen.getByRole("status");
    expect(said).toBeEmptyDOMElement();
    enter(DictationState.Listening(Date.now(), [], ""));
    expect(said).toHaveTextContent("Listening");
    enter(DictationState.Kept("Hi there.", KeptBecause.NoWindow));
    expect(said).toHaveTextContent("Not typed: no window is open to type in");
    enter(DictationState.Idle());
    expect(said).toBeEmptyDOMElement();
  });

  it("leaves the keyboard where it is when it is pressed", async () => {
    render(<input aria-label="Message" />);
    const message = screen.getByRole("textbox");
    message.focus();
    drawn(DictationState.Writing(""));
    await press("Cancel");
    expect(message).toHaveFocus();
  });

  it("offers the download, and says how big it is", async () => {
    const { asked, enter } = drawn(DictationState.Offered(661_288_775));
    expect(
      screen.getByRole("region", { name: "Set up dictation" }),
    ).toHaveTextContent("661 MB");
    await press("Download");
    enter(DictationState.Downloading(330_000_000, 660_000_000));
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    await press("Hide");
    await press("Stop");
    enter(DictationState.DownloadFailed());
    await press("Try again");
    expect(asked).toEqual(["download", "dismiss", "stop download", "download"]);
  });

  it("offers the model that tidies", async () => {
    const { asked } = drawn(DictationState.OfferedTidying(484_219_808));
    expect(
      screen.getByRole("region", { name: "Clean up what you say" }),
    ).toHaveTextContent("a one-time download of 484 MB");
    await press("Download");
    expect(asked).toEqual(["download"]);
  });

  it("keeps what was not typed, to copy", async () => {
    const { asked } = drawn(
      DictationState.Kept("Hi there.", KeptBecause.WindowChanged),
    );
    expect(
      screen.getByRole("region", { name: "Not typed: you switched windows" }),
    ).toHaveTextContent("Hi there.");
    await press("Copy");
    expect(await navigator.clipboard.readText()).toBe("Hi there.");
    expect(asked).toEqual(["dismiss"]);
  });
});
