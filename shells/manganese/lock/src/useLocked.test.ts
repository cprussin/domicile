import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type { UnlockRefused } from "@domicile-desktop/sdk/system";
import { UnlockRefusal } from "@domicile-desktop/sdk/system";
import { act, renderHook } from "@testing-library/react";

import { useLocked } from "./useLocked";

/** Let the hook's promises settle. */
const settled = () => new Promise((done) => setTimeout(done, 0));

/** A fake host whose lock a test sets. Records submitted passphrases. */
const client = () => {
  const fake = new FakeDesktop();
  const refusals = fakeListening<UnlockRefused>();
  fake.answer("session.unlockRefusals", refusals.answer);
  return {
    domicile: fake.domicile,
    get offered() {
      return fake.calls.flatMap((call) =>
        call[0] === "session.unlock" ? [call[1]] : [],
      );
    },
    refusals,
    /** The compositor refuses a passphrase. */
    refuses: async (refused: UnlockRefused) => {
      await act(async () => {
        refusals.say(refused);
        await settled();
      });
    },
    says: (locked: boolean) => {
      act(() => {
        fake.set({ session: { locked } });
      });
    },
  };
};

/** The monotonic clock the hook reads, frozen, in milliseconds. */
const NOW = 86_400_000;
const now = () => NOW;

describe("useLocked", () => {
  it("is open until the compositor has said otherwise", () => {
    // Starts unlocked. The compositor reports the lock state on connect;
    // starting locked would flash the lock screen on every connect.
    const host = client();

    const { result } = renderHook(() => useLocked(host.domicile));

    expect(result.current.locked).toBe(false);
  });

  it("is locked from the first render on a desk that is", () => {
    const host = client();
    host.says(true);
    const rendered: boolean[] = [];

    renderHook(() => {
      rendered.push(useLocked(host.domicile).locked);
    });

    expect(rendered).not.toContain(false);
  });

  it("is whichever the compositor last said, both ways round", () => {
    // Both directions in one test because the likely bug is an inversion, which
    // each direction alone would not catch.
    const host = client();
    const { result } = renderHook(() => useLocked(host.domicile));

    host.says(true);
    expect(result.current.locked).toBe(true);

    host.says(false);
    expect(result.current.locked).toBe(false);
  });

  describe("a passphrase", () => {
    it("is handed to the compositor and checked until it answers", () => {
      const host = client();
      const { result } = renderHook(() => useLocked(host.domicile));
      host.says(true);

      act(() => {
        result.current.unlock("open sesame");
      });

      expect(host.offered).toStrictEqual(["open sesame"]);
      expect(result.current.checking).toBe(true);
    });

    it("is refused by the compositor saying the desk is still locked", () => {
      // `locked: true` while a passphrase is pending is the refusal: nothing
      // else sends it to an already locked desktop.
      const host = client();
      const { result } = renderHook(() => useLocked(host.domicile));
      host.says(true);
      act(() => {
        result.current.unlock("wrong");
      });

      host.says(true);

      expect(result.current).toMatchObject({
        checking: false,
        locked: true,
        refusals: 1,
      });
    });

    it("is not refused by a desk that opened", () => {
      const host = client();
      const { result } = renderHook(() => useLocked(host.domicile));
      host.says(true);
      act(() => {
        result.current.unlock("open sesame");
      });

      host.says(false);

      expect(result.current).toMatchObject({
        checking: false,
        locked: false,
        refusals: 0,
      });
    });

    it("has its refusals forgotten when the desk opens", () => {
      // A count left over would shake the field again on the next lock.
      const host = client();
      const { result } = renderHook(() => useLocked(host.domicile));
      host.says(true);
      act(() => {
        result.current.unlock("wrong");
      });
      host.says(true);
      act(() => {
        result.current.unlock("open sesame");
      });

      host.says(false);
      host.says(true);

      expect(result.current.refusals).toBe(0);
    });

    it("is not refused by a desk that shut with nothing out", () => {
      // The lock transition itself is not an answer.
      const host = client();
      const { result } = renderHook(() => useLocked(host.domicile));

      host.says(true);

      expect(result.current.refusals).toBe(0);
    });
  });

  describe("a refusal", () => {
    /** A lock screen hearing the compositor's refusals. */
    const listening = async () => {
      const host = client();
      const hook = renderHook(() => useLocked(host.domicile, now));
      host.says(true);
      await act(settled);
      return { hook, host };
    };

    it("says why, and when the compositor takes the next passphrase", async () => {
      const { host, hook } = await listening();

      await host.refuses({
        failures: 3,
        refusal: UnlockRefusal.WrongPassphrase,
        retryInMs: 5000,
      });

      expect(hook.result.current.refused).toStrictEqual({
        refusal: UnlockRefusal.WrongPassphrase,
        retryAt: NOW + 5000,
      });
    });

    it("is forgotten when the desk opens", async () => {
      const { host, hook } = await listening();
      await host.refuses({
        failures: 1,
        refusal: UnlockRefusal.Unverifiable,
        retryInMs: 0,
      });

      host.says(false);

      expect(hook.result.current.refused).toBeUndefined();
    });

    it("stops being heard once the lock screen goes", async () => {
      const { host, hook } = await listening();

      hook.unmount();

      await settled();
      expect(host.refusals.stopped).toBe(true);
    });
  });
});
