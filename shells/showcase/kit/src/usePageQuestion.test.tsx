import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import {
  WEBVIEW_DIALOG_EVENT,
  WEBVIEW_DIALOG_WITHDRAWN_EVENT,
  WEBVIEW_PERMISSION_REQUEST_EVENT,
  WEBVIEW_PICKER_EVENT,
  WEBVIEW_PROMPT_EVENT,
  WEBVIEW_SIGN_IN_EVENT,
} from "@domicile-desktop/sdk/webview-element";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";
import { useState } from "react";

import type { Question } from "./question";
import { FieldKind } from "./question";
import { usePageQuestion } from "./usePageQuestion";

const page = () => {
  const fake = new FakeDesktop();
  fake.openBrowser("https://example.com/");
  const seen: { question: Question | undefined } = { question: undefined };
  const Page = () => {
    // `null` is React's value for a ref with no element.
    const [view, setView] = useState<HTMLWebViewElement | null>(null);
    seen.question = usePageQuestion("1", view);
    return <webview ref={setView} window="1" />;
  };
  render(
    <FakeDomicile fake={fake}>
      <Page />
    </FakeDomicile>,
  );
  const calls: unknown[][] = [];
  const answers = (...names: string[]) =>
    Object.fromEntries(
      names.map((name) => [
        name,
        (...of: unknown[]) => {
          calls.push([name, ...of]);
        },
      ]),
    );
  return {
    answers,
    ask: (type: string, fields: object) => {
      const event = Object.assign(
        new Event(type, { cancelable: true }),
        fields,
      );
      act(() => {
        document.querySelector("webview")?.dispatchEvent(event);
      });
      return event;
    },
    calls,
    fake,
    question: (): Question => {
      if (seen.question === undefined) {
        throw new Error("the page asks nothing");
      } else {
        return seen.question;
      }
    },
    seen,
  };
};

const run = (answer: (() => void) | undefined) => {
  act(() => {
    answer?.();
  });
};

describe("usePageQuestion", () => {
  it("asks a page's prompt, and gives it what was typed", () => {
    const { answers, ask, calls, question, seen } = page();
    const event = ask(WEBVIEW_DIALOG_EVENT, {
      defaultValue: "me",
      dialogType: "prompt",
      message: "Your name?",
      origin: "https://example.com",
      ...answers("accept", "dismiss"),
    });
    expect(event.defaultPrevented).toBe(true);
    expect(question()).toMatchObject({
      fields: [{ initial: "me", kind: FieldKind.Text }],
      message: "Your name?",
      title: "example.com says",
    });
    run(() => question().yes.run({ text: "you" }));
    expect(calls).toEqual([["accept", "you"]]);
    expect(seen.question).toBeUndefined();
  });

  it("gives an alert one answer", () => {
    const { answers, ask, question } = page();
    ask(WEBVIEW_DIALOG_EVENT, {
      defaultValue: "",
      dialogType: "alert",
      message: "Done",
      origin: "null",
      ...answers("accept", "dismiss"),
    });
    expect(question().title).toBe("This page says");
    expect(question().others).toEqual([]);
  });

  it("drops a question the browser took back", () => {
    const { answers, ask, seen } = page();
    ask(WEBVIEW_DIALOG_EVENT, {
      defaultValue: "",
      dialogType: "confirm",
      message: "Sure?",
      origin: "https://example.com",
      ...answers("accept", "dismiss"),
    });
    ask(WEBVIEW_DIALOG_WITHDRAWN_EVENT, {});
    expect(seen.question).toBeUndefined();
  });

  it("lets the user allow or block a permission, or leave it", () => {
    const { answers, ask, calls, question } = page();
    ask(WEBVIEW_PERMISSION_REQUEST_EVENT, {
      origin: "https://meet.example",
      permissions: ["camera", "microphone"],
      ...answers("allow", "deny", "dismiss"),
    });
    expect(question()).toMatchObject({
      details: ["Camera", "Microphone"],
      grants: true,
      title: "meet.example wants to use:",
    });
    expect(question().others.map(({ label }) => label)).toEqual([
      "Not now",
      "Block",
    ]);
    run(() => question().others[1]?.run({}));
    expect(calls).toEqual([["deny"]]);
  });

  it("asks for a name and password, and hides the password", () => {
    const { answers, ask, calls, question } = page();
    ask(WEBVIEW_SIGN_IN_EVENT, {
      proxy: false,
      realm: "",
      secure: false,
      url: "http://router.example/",
      ...answers("signIn", "dismiss"),
    });
    expect(question().fields.map(({ kind }) => kind)).toEqual([
      FieldKind.Text,
      FieldKind.Secret,
    ]);
    expect(question().message).toContain("isn't private");
    run(() => question().yes.run({ password: "b", username: "a" }));
    expect(calls).toEqual([["signIn", "a", "b"]]);
  });

  it("offers a list's suggestions, and answers with the one picked", () => {
    const { answers, ask, calls, question } = page();
    ask(WEBVIEW_PICKER_EVENT, {
      anchorHeight: 1,
      anchorWidth: 1,
      anchorX: 1,
      anchorY: 1,
      kind: "list",
      labels: ["", "Bee"],
      max: "",
      min: "",
      options: ["a", "b"],
      step: "",
      value: "a",
      ...answers("choose", "cancel"),
    });
    expect(question().fields).toMatchObject([
      {
        initial: "a",
        options: [
          { label: "a", value: "a" },
          { label: "Bee", value: "b" },
        ],
      },
    ]);
    run(() => question().yes.run({ value: "b" }));
    expect(calls).toEqual([["choose", "b"]]);
  });

  it("asks which certificate to sign in with, by its place in the list", () => {
    const { answers, ask, calls, question } = page();
    ask(WEBVIEW_PROMPT_EVENT, {
      details: ["Ada\nCA", "Bob\nCA"],
      kind: "client-certificate",
      origin: "https://example.com",
      pin: "",
      subject: "",
      ...answers("accept", "dismiss"),
    });
    run(() => question().yes.run({ choice: "1" }));
    expect(calls).toEqual([["accept", 1, ""]]);
  });

  it("asks an app's message box with the app's own buttons", () => {
    const { fake, question } = page();
    act(() => {
      fake.changeBrowser("1", {
        messageBox: JSON.stringify({
          buttons: ["Cancel", "Quit", "Hide"],
          cancelId: 0,
          checkboxChecked: false,
          checkboxLabel: "Don't ask again",
          defaultId: 1,
          detail: "Downloads will stop.",
          id: 4,
          message: "Quit?",
          title: "",
          type: "question",
        }),
      });
    });
    expect(question().yes.label).toBe("Quit");
    expect(question().others.map(({ label }) => label)).toEqual([
      "Cancel",
      "Hide",
    ]);
    run(() => question().yes.run({ checked: "yes" }));
    expect(fake.calls).toContainEqual([
      "browser.answerMessageBox",
      "1",
      1,
      true,
      4,
    ]);
    run(() => question().others[1]?.run({ checked: "yes" }));
    expect(fake.calls).toContainEqual([
      "browser.answerMessageBox",
      "1",
      2,
      true,
      4,
    ]);
  });
});
