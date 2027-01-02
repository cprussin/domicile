import { afterEach, describe, expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";

import { askDeskToTry, stepFor, tellDesk, useTourKeys } from "./tour-keys";

const key = (init: KeyboardEventInit, target?: HTMLElement) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, ...init });
  const on = target ?? document.createElement("div");
  document.body.append(on);
  let step: -1 | 1 | undefined;
  on.addEventListener("keydown", (pressed) => {
    step = stepFor(pressed);
  });
  on.dispatchEvent(event);
  on.remove();
  return step;
};

test("← goes back and → goes on", () => {
  expect(key({ key: "ArrowLeft" })).toBe(-1);
  expect(key({ key: "ArrowRight" })).toBe(1);
});

test("any other key, or an arrow held with another, does nothing", () => {
  expect(key({ key: "ArrowUp" })).toBeUndefined();
  expect(key({ key: "a" })).toBeUndefined();
  expect(key({ key: "ArrowRight", metaKey: true })).toBeUndefined();
  expect(key({ key: "ArrowRight", shiftKey: true })).toBeUndefined();
});

test("an arrow typed into a box moves the caret, not the tour", () => {
  expect(
    key({ key: "ArrowRight" }, document.createElement("input")),
  ).toBeUndefined();
});

describe("useTourKeys", () => {
  const listen = (active: boolean) => {
    const steps: number[] = [];
    const tries: true[] = [];
    const hook = renderHook(() => {
      useTourKeys(
        active,
        (step) => steps.push(step),
        () => tries.push(true),
      );
    });
    return { hook, steps, tries };
  };
  // A channel's messages arrive a turn later.
  const arrived = () => new Promise((resolve) => setTimeout(resolve, 20));

  afterEach(() => {
    window.sessionStorage.clear();
  });

  test("steps for its window's pages", async () => {
    const { hook, steps } = listen(true);

    tellDesk(1);
    tellDesk(-1);
    await arrived();

    expect(steps).toEqual([1, -1]);
    hook.unmount();
  });

  test("opens its way to try Domicile when a window's page asks, which learns there's a desk", async () => {
    expect(askDeskToTry()).toBe(false);
    const { hook, steps, tries } = listen(true);

    expect(askDeskToTry()).toBe(true);
    await arrived();

    expect(tries).toEqual([true]);
    expect(steps).toEqual([]);
    hook.unmount();
  });

  test("ignores another tab's desk, anything else said, and everything until the desk is up", async () => {
    const idle = listen(false);
    expect(window.sessionStorage.getItem("domicile-site:desk")).toBeNull();
    const { hook, steps } = listen(true);
    const channel = new BroadcastChannel("domicile-site:tour");

    channel.postMessage({ desk: "another tab's", tour: 1 });
    channel.postMessage({
      desk: window.sessionStorage.getItem("domicile-site:desk"),
      tour: 5,
    });
    channel.postMessage("next");
    await arrived();
    channel.close();

    expect(steps).toEqual([]);
    expect(idle.steps).toEqual([]);
    hook.unmount();
    idle.hook.unmount();
  });

  test("tells nothing once the desk is gone", () => {
    const { hook } = listen(true);
    hook.unmount();

    expect(window.sessionStorage.getItem("domicile-site:desk")).toBeNull();
  });
});
