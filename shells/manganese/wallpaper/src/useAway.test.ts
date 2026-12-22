import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import { act, renderHook } from "@testing-library/react";

import { useAway } from "./useAway";

/** The hook on a desk whose idle watch has started. */
const watching = async () => {
  const fake = new FakeDesktop();
  const idle = fakeListening<boolean>();
  fake.answer("session.idleAfter", idle.answer);
  const hook = renderHook(() => useAway(fake.domicile));
  await act(settled);
  return {
    fake,
    hook,
    idle,
    /** The desk goes idle, or comes back. */
    says: async (value: boolean) => {
      idle.say(value);
      await act(settled);
    },
  };
};

/** Let the hook's promises settle. */
const settled = () => new Promise<void>((done) => setTimeout(done, 0));

describe("useAway", () => {
  it("watches for a minute without anybody at the desk", async () => {
    // As long as a photograph shows: a desk left alone that long would
    // otherwise crossfade unseen.
    const { fake } = await watching();

    expect(fake.calls).toStrictEqual([["session.idleAfter", 60]]);
  });

  it("is present until the compositor says otherwise, both ways round", async () => {
    const { hook, says } = await watching();
    expect(hook.result.current).toBe(false);

    await says(true);
    expect(hook.result.current).toBe(true);

    await says(false);
    expect(hook.result.current).toBe(false);
  });

  it("stops watching once the wallpaper goes", async () => {
    const { hook, idle } = await watching();

    hook.unmount();

    await settled();
    expect(idle.stopped).toBe(true);
  });
});
