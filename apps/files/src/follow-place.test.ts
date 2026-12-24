import { describe, expect, it } from "bun:test";
import { settled } from "@domicile-desktop/app-host-client/fake";

import { followPlace, pauseAfter } from "./follow-place";

/** Loads a test answers one at a time, and watches it sets off. */
const driven = (folders: readonly string[] = []) => {
  const loads: PromiseWithResolvers<{ folders: readonly string[] }>[] = [];
  const watched = new Map<string, () => void>();
  const shown: unknown[] = [];
  const failed: unknown[] = [];
  const stop = followPlace({
    folders,
    load: () => {
      const load = Promise.withResolvers<{ folders: readonly string[] }>();
      loads.push(load);
      return load.promise;
    },
    now: () => 0,
    onFailure: (error) => failed.push(error),
    onLoaded: (held) => shown.push(held),
    pause: () => Promise.resolve(),
    watch: (path, changed) => {
      watched.set(path, changed);
      return () => watched.delete(path);
    },
  });
  return { failed, loads, shown, stop, watched };
};

describe(followPlace, () => {
  it("loads again on a change, and once more for changes while it loads", async () => {
    const { loads, shown, stop, watched } = driven();
    loads[0]?.resolve({ folders: ["/f"] });
    await settled();
    watched.get("/f")?.();
    await settled();
    expect(loads).toHaveLength(2);
    watched.get("/f")?.();
    watched.get("/f")?.();
    loads[1]?.resolve({ folders: ["/g"] });
    await settled();
    expect(loads).toHaveLength(3);
    expect([...watched.keys()]).toEqual(["/g"]);
    expect(shown).toEqual([{ folders: ["/f"] }, { folders: ["/g"] }]);
    stop();
    expect(watched.size).toBe(0);
  });

  it("hears a change made while it loads for the first time", async () => {
    const { loads, stop, watched } = driven(["/f"]);
    watched.get("/f")?.();
    loads[0]?.resolve({ folders: ["/f"] });
    await settled();
    expect(loads).toHaveLength(2);
    stop();
  });

  it("says why a load failed, and nothing once stopped", async () => {
    const { failed, loads, shown, stop } = driven();
    loads[0]?.reject(new Error("no"));
    await settled();
    expect(failed).toEqual([new Error("no")]);
    stop();

    const stopped = driven();
    stopped.stop();
    stopped.loads[0]?.resolve({ folders: ["/f"] });
    await settled();
    expect(stopped.shown).toEqual([]);
    expect(stopped.watched.size).toBe(0);
    expect(shown).toEqual([]);
  });
});

describe(pauseAfter, () => {
  it("leaves a slow place longer, within reason", () => {
    expect(pauseAfter(10)).toBe(250);
    expect(pauseAfter(1000)).toBe(3000);
    expect(pauseAfter(60_000)).toBe(5000);
  });
});
