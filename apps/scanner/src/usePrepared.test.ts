import { describe, expect, it, mock } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import type { Page } from "./documents";
import type { Prepared } from "./scanner-service";
import { DOCUMENT } from "./settings";
import { usePrepared } from "./usePrepared";

const page = (name: string, turned: Page["turned"] = 0): Page => ({
  dpi: 300,
  height: 10,
  id: name,
  path: `/pages/${name}.png`,
  turned,
  width: 10,
});

const READY: Prepared = {
  bytes: 10,
  firstLine: "Lease",
  plainBytes: 100,
  text: "read",
};

const render = (
  prepare: () => Promise<Prepared>,
  pages: readonly Page[] = [page("a"), page("b")],
) => {
  const maker = { prepare: mock(prepare) };
  const onFailure = mock();
  const hook = renderHook(
    (props: { pages: readonly Page[]; save: typeof DOCUMENT.save }) =>
      usePrepared({ maker, onFailure, ...props }),
    { initialProps: { pages, save: DOCUMENT.save } },
  );
  return { hook, maker, onFailure };
};

describe("usePrepared", () => {
  it("makes every page ready", async () => {
    const { hook, maker } = render(async () => READY);
    expect(hook.result.current.ready).toBeFalse();
    await waitFor(() => {
      expect(hook.result.current.ready).toBeTrue();
    });
    expect(hook.result.current.of(page("a"))).toEqual(READY);
    expect(maker.prepare).toHaveBeenCalledTimes(2);
  });

  it("makes only what changed ready again", async () => {
    const { hook, maker } = render(async () => READY);
    await waitFor(() => {
      expect(hook.result.current.ready).toBeTrue();
    });
    hook.rerender({ pages: [page("a", 1), page("b")], save: DOCUMENT.save });
    expect(hook.result.current.ready).toBeFalse();
    await waitFor(() => {
      expect(hook.result.current.ready).toBeTrue();
    });
    expect(maker.prepare).toHaveBeenCalledTimes(3);
    hook.rerender({
      pages: [page("a", 1), page("b")],
      save: { ...DOCUMENT.save, title: "Lease" },
    });
    expect(hook.result.current.ready).toBeTrue();
  });

  it("keeps a page that was ready once it had changed back", async () => {
    let finish: (made: Prepared) => void = () => undefined;
    const { hook } = render(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      [page("a")],
    );
    await waitFor(() => {
      finish(READY);
      expect(hook.result.current.ready).toBeTrue();
    });
    hook.rerender({ pages: [page("a", 1)], save: DOCUMENT.save });
    hook.rerender({ pages: [page("a")], save: DOCUMENT.save });
    expect(hook.result.current.ready).toBeTrue();
  });

  it("makes the rest ready when one can't be, and that one when told to", async () => {
    const answers = [() => Promise.reject(new Error("full"))];
    const { hook, maker, onFailure } = render(
      () => answers.shift()?.() ?? Promise.resolve(READY),
    );
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
    // The failure is told outside React, maybe before the page that is ready
    // is drawn.
    await waitFor(() => {
      expect(hook.result.current.of(page("b"))).toEqual(READY);
    });
    expect(hook.result.current.of(page("a"))).toBeUndefined();
    act(() => {
      hook.result.current.retry();
    });
    await waitFor(() => {
      expect(hook.result.current.ready).toBeTrue();
    });
    expect(maker.prepare).toHaveBeenCalledTimes(3);
  });

  it("says nothing again when told to try and it still can't", async () => {
    const { hook, maker, onFailure } = render(
      () => Promise.reject(new Error("full")),
      [page("a")],
    );
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
    act(() => {
      hook.result.current.retry();
    });
    await waitFor(() => {
      expect(maker.prepare).toHaveBeenCalledTimes(2);
    });
    await act(async () => undefined);
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it("says a page can't be made ready though told to try before it failed", async () => {
    const making = Promise.withResolvers<Prepared>();
    const { hook, maker, onFailure } = render(
      () => making.promise,
      [page("a")],
    );
    await waitFor(() => {
      expect(maker.prepare).toHaveBeenCalledTimes(1);
    });
    act(() => {
      hook.result.current.retry();
    });
    making.reject(new Error("full"));
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
  });

  it("makes a page ready that failed as another came in", async () => {
    const making = Promise.withResolvers<Prepared>();
    const answers = [making.promise];
    const { hook, maker, onFailure } = render(
      () => answers.shift() ?? Promise.resolve(READY),
      [page("a")],
    );
    await waitFor(() => {
      expect(maker.prepare).toHaveBeenCalledTimes(1);
    });
    hook.rerender({ pages: [page("a"), page("b")], save: DOCUMENT.save });
    making.reject(new Error("full"));
    await waitFor(() => {
      expect(hook.result.current.ready).toBeTrue();
    });
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("says why a page can't be made ready", async () => {
    const why = new Error("full");
    const { hook, onFailure } = render(() => Promise.reject(why));
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledWith(why);
    });
    await act(async () => undefined);
    expect(hook.result.current.ready).toBeFalse();
  });
});
