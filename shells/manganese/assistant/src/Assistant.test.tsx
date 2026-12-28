import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import type { AssistantState } from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccount,
  AssistantAnswer,
  AssistantEntry,
  AssistantFailureKind,
  AssistantPhase,
  AssistantProvider,
  AssistantStepStatus,
} from "@domicile-desktop/sdk/assistant";
import { DisplayProvider } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Assistant } from "./Assistant";
import type { Assisting } from "./create-assisting";
import { DeskWindowKind } from "./desk-window";
import type { AssistingState } from "./state";
import { ListensUntil, Notice, Service, Talk, Voice } from "./state";

const MAIL = { id: "7", kind: DeskWindowKind.Browser, title: "Mail" };
const CALENDAR = { id: "9", kind: DeskWindowKind.Browser, title: "Calendar" };

const said = (state: Partial<AssistantState>): Service =>
  Service.Running({
    account: AssistantAccount.SignedIn(undefined),
    ask: undefined,
    call: undefined,
    entries: [],
    failure: undefined,
    keys: [],
    phase: AssistantPhase.Idle,
    ...state,
  });

/** Draws the assistant in `first`, and records what it is told to do. */
const drawn = (first: Partial<AssistingState>) => {
  const asked: string[] = [];
  const listeners = new Set<() => void>();
  const at: { state: AssistingState } = {
    state: {
      calling: false,
      draft: "",
      handsFree: false,
      notice: undefined,
      open: true,
      sending: undefined,
      service: said({}),
      shares: true,
      talk: Talk.Off(),
      typing: true,
      voice: Voice.Quiet(),
      window: MAIL,
      ...first,
    },
  };
  const enter = (change: Partial<AssistingState>) => {
    act(() => {
      at.state = { ...at.state, ...change };
      for (const onChange of listeners) {
        onChange();
      }
    });
  };
  const ask = (what: string) => () => {
    asked.push(what);
  };
  const assisting: Assisting = {
    allow: () => undefined,
    answer: (id, answer) => {
      asked.push(`${AssistantAnswer[answer]} to ${id}`);
    },
    back: ask("back"),
    cancelSignIn: ask("cancel sign-in"),
    close: ask("close"),
    downloadSpeech: ask("download"),
    downloadVoice: ask("download voice"),
    draft: (draft) => {
      enter({ draft });
    },
    end: () => undefined,
    finishTalking: ask("finish talking"),
    handsFree: ask("hands-free"),
    hush: ask("hush"),
    leave: ask("leave"),
    letIn: () => undefined,
    onTheDesk: () => undefined,
    openSettings: ask("open settings"),
    press: () => undefined,
    release: () => undefined,
    send: ask("send"),
    share: (shares) => {
      enter({ shares });
    },
    signIn: ask("sign in"),
    state: () => at.state,
    stop: ask("stop"),
    stopVoiceDownload: ask("stop voice download"),
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    talk: ask("talk"),
    type: (window) => {
      asked.push(`type in ${window?.title ?? "nothing"}`);
      enter({ typing: true });
    },
    vouches: () => false,
  };
  render(
    <DisplayProvider
      source={{ displays: undefined, onDisplays: () => () => undefined }}
    >
      <Assistant
        assisting={assisting}
        draw={() => Promise.resolve(Ok("data:image/png;base64,AA=="))}
        onShow={(window) => asked.push(`show ${window.title}`)}
        screen="DP-1"
        userWindow={MAIL}
        workWindow={CALENDAR}
      />
    </DisplayProvider>,
  );
  return { asked, enter };
};

const press = (name: string) =>
  userEvent.setup().click(screen.getByRole("button", { name }));

const message = () => screen.getByRole("textbox", { name: "Message" });

describe(Assistant, () => {
  it("shows nothing until it is opened", () => {
    drawn({ open: false });
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("takes what is typed, with the keyboard already in the box", async () => {
    const { asked } = drawn({});
    expect(message()).toHaveFocus();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await userEvent.setup().keyboard("Move it{Enter}");
    expect(message()).toHaveValue("Move it");
    expect(asked).toEqual(["send"]);
  });

  it("says which window it sees, and lets the user say no", async () => {
    drawn({});
    expect(screen.getByText("Can see: Mail")).toBeInTheDocument();
    await press("Don’t share");
    expect(screen.getByText("Can’t see: Mail")).toBeInTheDocument();
    await press("Share");
    expect(screen.getByText("Can see: Mail")).toBeInTheDocument();
  });

  it("goes back on Escape, only while it has the keyboard", async () => {
    const { asked, enter } = drawn({});
    await userEvent.setup().keyboard("{Escape}");
    expect(asked).toEqual(["back"]);
    enter({ typing: false });
    await userEvent.setup().keyboard("{Escape}");
    expect(asked).toEqual(["back"]);
  });

  it("asks a new user to sign in, saying what OpenAI gets", async () => {
    const { asked, enter } = drawn({
      service: said({ account: AssistantAccount.SignedOut() }),
    });
    expect(
      screen.getByText(/OpenAI gets what you ask and the windows it uses/),
    ).toBeInTheDocument();
    await press("Sign in with ChatGPT");
    enter({ service: said({ account: AssistantAccount.SigningIn() }) });
    await press("Cancel");
    expect(asked).toEqual(["sign in", "cancel sign-in"]);
  });

  it("sends a user with an API key to Settings, and again if it fails", async () => {
    const { asked, enter } = drawn({
      service: said({ account: AssistantAccount.SignedOut() }),
    });
    await press("Use another model with an API key");
    enter({
      service: said({
        account: AssistantAccount.SignedOut(),
        failure: {
          detail: "Claude refused your API key",
          kind: AssistantFailureKind.Key,
        },
        keys: [AssistantProvider.Claude],
      }),
    });
    expect(screen.getByText("Claude refused your API key")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeVisible();
    await press("Open Settings");
    expect(asked).toEqual(["open settings", "open settings"]);
  });

  it("listens until the chord is let go, or Send", async () => {
    const { asked, enter } = drawn({
      talk: Talk.Listening(ListensUntil.Release, [0.5], ""),
    });
    expect(
      screen.getByRole("heading", { name: "Listening" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    enter({ talk: Talk.Listening(ListensUntil.Press, [], "Move the") });
    await press("Send");
    await press("Cancel");
    expect(asked).toEqual(["finish talking", "back"]);
  });

  it("shows the words so far, and hands-free the last answer before them", async () => {
    const { asked, enter } = drawn({
      handsFree: true,
      service: said({
        entries: [AssistantEntry.You("Hi"), AssistantEntry.Said("It rains.")],
      }),
      talk: Talk.Listening(ListensUntil.Pause, [], ""),
      typing: false,
      voice: Voice.Offered(132_000_000),
    });
    expect(screen.getByText("It rains.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download" })).toBeEnabled();
    enter({ talk: Talk.Listening(ListensUntil.Pause, [], "And tom") });
    expect(screen.getByText("And tom")).toBeInTheDocument();
    expect(screen.queryByText("It rains.")).toBeNull();
    await press("Stop listening");
    expect(asked).toEqual(["back"]);
  });

  it("says who hears the user on a call", () => {
    const { enter } = drawn({
      calling: true,
      handsFree: true,
      talk: Talk.Starting(),
      typing: false,
    });
    expect(screen.getByRole("heading", { name: "Calling" })).toBeVisible();
    enter({ talk: Talk.Listening(ListensUntil.Pause, [], "And tom") });
    expect(screen.getByRole("heading", { name: "Listening" })).toBeVisible();
    expect(screen.getByText("And tom")).toBeInTheDocument();
    expect(screen.getByText("Heard by OpenAI")).toBeInTheDocument();
    expect(screen.queryByText("Heard on this computer")).toBeNull();
  });

  it("leads to Settings for the key a call takes", async () => {
    const { asked } = drawn({ notice: Notice.NoKeyToCall() });
    await press("Open Settings");
    expect(asked).toEqual(["open settings"]);
  });

  it("shows what it does and where, and stops", async () => {
    const { asked, enter } = drawn({
      service: said({
        entries: [
          AssistantEntry.You("Move it"),
          ...["a", "b", "c", "d"].map((step) =>
            AssistantEntry.Did(step, AssistantStepStatus.Done),
          ),
          AssistantEntry.Did("Moving it", AssistantStepStatus.Running),
        ],
        phase: AssistantPhase.Working,
      }),
      typing: false,
    });
    expect(screen.getByText("You: Move it")).toBeInTheDocument();
    expect(screen.getByText("1 earlier step")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(
      await screen.findByRole("img", { name: "Calendar, where it works" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    await press("Watch it work");
    await press("Stop");
    expect(asked).toEqual(["show Calendar", "stop"]);
    expect(screen.queryByLabelText("Listening:")).toBeNull();
    enter({
      handsFree: true,
      talk: Talk.Listening(ListensUntil.Pause, [], undefined),
    });
    expect(screen.getByLabelText("Listening:")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Working" })).toBeVisible();
    enter({ typing: true });
    expect(message()).toHaveFocus();
  });

  it("asks before a risky step, showing what it wrote", async () => {
    const service = said({
      ask: {
        again: undefined,
        id: "3",
        what: "Click “Send” in Mail",
        wrote: ["See you!"],
      },
      phase: AssistantPhase.Asking,
    });
    const { asked, enter } = drawn({ service, typing: false });
    expect(screen.getByText("Click “Send” in Mail")).toBeInTheDocument();
    expect(screen.getByText("See you!")).toBeInTheDocument();
    // It leaves the keyboard until it is called for, and then says no first.
    expect(document.body).toHaveFocus();
    enter({ typing: true });
    expect(screen.getByRole("button", { name: "Don’t" })).toHaveFocus();
    // Not to a step that sends: the next could send anything.
    expect(screen.queryByRole("switch")).toBeNull();
    // Too soon to have been read.
    await press("Allow");
    expect(asked).toEqual([]);
    await press("Don’t");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Allow" })).toBeEnabled();
    });
    await press("Allow");
    await press("Stop");
    expect(asked).toEqual(["No to 3", "Yes to 3", "stop"]);
  });

  it("shows a long step in a box to scroll, line by line", async () => {
    const what = `Run sh -c '${"true\n".repeat(200)}rm -r Photos'`;
    const { enter } = drawn({
      service: said({
        ask: { again: undefined, id: "3", what, wrote: ["cd ~"] },
        phase: AssistantPhase.Asking,
      }),
      typing: false,
    });
    expect(screen.getByRole("heading")).toHaveTextContent("Allow this?");
    const step = screen.getByRole("region", { name: "It wants to" });
    expect(within(step).getByRole("paragraph").textContent).toBe(what);
    // The arrow keys scroll what can be focused.
    enter({ typing: true });
    await userEvent.setup().tab({ shift: true });
    await userEvent.setup().tab({ shift: true });
    expect(screen.getByRole("region", { name: "It wrote" })).toHaveFocus();
    await userEvent.setup().tab({ shift: true });
    expect(step).toHaveFocus();
  });

  it("offers not to ask again where a yes can stand", async () => {
    const service = said({
      ask: {
        again: "typing and addresses on mail.example",
        id: "3",
        what: "Type “hi” on mail.example",
        wrote: [],
      },
      phase: AssistantPhase.Asking,
    });
    const { asked } = drawn({ service, typing: false });
    await userEvent.setup().click(
      screen.getByRole("switch", {
        name: "Don’t ask again for typing and addresses on mail.example",
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Allow" })).toBeEnabled();
    });
    await press("Allow");
    expect(asked).toEqual(["YesFromNowOn to 3"]);
  });

  it("can't be answered by what was being typed when it came up", async () => {
    const { asked, enter } = drawn({});
    enter({
      service: said({
        ask: { again: undefined, id: "3", what: "Click “Send”", wrote: [] },
        phase: AssistantPhase.Asking,
      }),
    });
    await userEvent.setup().keyboard("ok {Enter}");
    expect(asked).toEqual([]);
  });

  it("says what it did, and takes another ask once the box is pressed", async () => {
    const { asked } = drawn({
      service: said({
        entries: [
          AssistantEntry.You("Move it"),
          AssistantEntry.Did("Moved it", AssistantStepStatus.Done),
          AssistantEntry.Said("It is moved."),
        ],
      }),
      typing: false,
    });
    expect(screen.getByRole("heading", { name: "Done" })).toBeInTheDocument();
    expect(screen.getByText("It is moved.")).toBeInTheDocument();
    expect(message()).not.toHaveFocus();
    await press("Show the window");
    await userEvent.setup().click(message());
    expect(message()).toHaveFocus();
    await press("Close");
    expect(asked).toEqual(["show Calendar", "type in Mail", "close"]);
  });

  it("says why it could not, in plain words", async () => {
    const { asked, enter } = drawn({
      service: said({
        entries: [AssistantEntry.You("Hi")],
        failure: { detail: "", kind: AssistantFailureKind.LimitReached },
      }),
    });
    expect(
      screen.getByRole("heading", {
        name: "Your ChatGPT plan is used up for now",
      }),
    ).toBeInTheDocument();
    enter({
      service: said({
        failure: { detail: "locked", kind: AssistantFailureKind.Keyring },
      }),
    });
    await press("Sign in with ChatGPT");
    expect(asked).toEqual(["sign in"]);
  });

  it("offers what reading aloud needs, and goes quiet when told", async () => {
    const { asked, enter } = drawn({
      service: said({
        entries: [AssistantEntry.You("Hi"), AssistantEntry.Said("Hello.")],
      }),
      typing: false,
      voice: Voice.Offered(131_889_583),
    });
    expect(screen.getByText(/download a voice once: 132 MB/)).toBeVisible();
    await press("Download");
    enter({ voice: Voice.Downloading(40_000_000, 131_889_583) });
    expect(screen.getByText(/40 MB of 132 MB/)).toBeVisible();
    await press("Stop");
    enter({ voice: Voice.NotDownloaded() });
    await press("Try again");
    enter({ voice: Voice.Speaking() });
    await press("Stop talking");
    expect(asked).toEqual([
      "download voice",
      "stop voice download",
      "download voice",
      "hush",
    ]);
  });

  it("offers what talking needs", async () => {
    const { asked } = drawn({
      notice: Notice.SpeechNotDownloaded(661_288_775),
    });
    expect(screen.getByRole("alert")).toHaveTextContent("661 MB");
    await press("Download");
    expect(asked).toEqual(["download"]);
  });
});
