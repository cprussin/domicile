import { describe, expect, it } from "bun:test";

import type { Unit } from "../attribution";
import { allows } from "./check";
import { checkedDesktop } from "./desktop";
import { unit } from "./unit.fixture";

const OWN = unit("own", {
  endpoints: ["https://a.test/"],
  network: true,
  programs: ["pactl"],
});
const PLAIN = unit("plain");
const DEPENDENCY = unit("dep", { dependency: true });

/** A desktop, with `as` to run a call as a package. */
const desktop = () => {
  const running: Unit[] = [];
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return name;
    };
  const domicile = checkedDesktop(
    {
      apps: {
        open: record("open"),
        openFile: record("openFile"),
        openLink: record("openLink"),
        openTerminal: record("openTerminal"),
        runCommand: record("runCommand"),
      },
      browser: { fetch: record("fetch"), open: record("open") },
      clipboard: { copy: record("copy"), entries: ["a secret"] },
      downloads: {
        clear: record("clear"),
        done: { clear: record("done.clear") },
      },
      effects: { register: record("register") },
      processes: { run: record("run") },
      version: "1",
    },
    "https://shell.test/",
    () => running.at(-1) ?? DEPENDENCY,
    allows,
  );
  const as = <T>(who: Unit, call: () => T): T => {
    running.push(who);
    try {
      return call();
    } finally {
      running.pop();
    }
  };
  return { as, calls, domicile };
};

describe(checkedDesktop, () => {
  it("gives a dependency that holds it nothing", () => {
    const { as, calls, domicile } = desktop();
    expect(() => as(DEPENDENCY, () => domicile.downloads.clear())).toThrow(
      "refused: dep uses desktop downloads.clear",
    );
    expect(calls).toEqual([]);
  });

  it("checks a call under a namespace's own object", () => {
    const { as, calls, domicile } = desktop();
    const { done } = domicile.downloads;
    expect(() => as(DEPENDENCY, () => done.clear())).toThrow(
      "refused: dep uses desktop downloads.done.clear",
    );
    as(PLAIN, () => done.clear());
    expect(calls).toEqual([["done.clear"]]);
  });

  it("reads a value for the tree's packages alone", () => {
    const { as, domicile } = desktop();
    const { clipboard } = domicile;
    expect(as(PLAIN, () => clipboard.entries)).toEqual(["a secret"]);
    expect(as(PLAIN, () => domicile.version)).toBe("1");
    as(DEPENDENCY, () => {
      expect(clipboard.entries).toBeUndefined();
      expect({ ...clipboard }.entries).toBeUndefined();
      expect(domicile.version).toBeUndefined();
    });
  });

  it("starts the programs a package's policy names", () => {
    const { as, calls, domicile } = desktop();
    as(OWN, () => domicile.processes.run(["pactl", "info"], { env: {} }));
    expect(calls).toEqual([["run", ["pactl", "info"], { env: {} }]]);
    expect(() => as(OWN, () => domicile.processes.run(["sh"]))).toThrow(
      "refused: own uses programs sh",
    );
  });

  it("runs the argv it checked, not one that changes", () => {
    const { as, calls, domicile } = desktop();
    let reads = 0;
    const argv = {
      get 0() {
        reads += 1;
        return reads === 1 ? "pactl" : "sh";
      },
      length: 1,
    };
    as(OWN, () => domicile.processes.run(argv));
    expect(calls).toEqual([["run", ["pactl"]]]);
  });

  it("opens and fetches addresses for a package with the network", () => {
    const { as, calls, domicile } = desktop();
    for (const open of ["browser", "apps"] as const) {
      const call = () =>
        open === "browser"
          ? domicile.browser.open("https://b.test/")
          : domicile.apps.openLink("https://b.test/");
      as(OWN, call);
      expect(() => as(PLAIN, call)).toThrow("refused: plain uses network");
    }
    as(OWN, () => domicile.browser.fetch("https://a.test/"));
    expect(() =>
      as(OWN, () => domicile.browser.fetch("https://b.test/")),
    ).toThrow("refused: own uses endpoint https://b.test/");
    expect(calls).toHaveLength(3);
  });

  it("opens Domicile's own pages, which reach no network, for any package", () => {
    const { as, calls, domicile } = desktop();
    const call = () => domicile.apps.openLink("domicile://settings/privacy");
    as(PLAIN, call);
    expect(calls).toEqual([["openLink", "domicile://settings/privacy"]]);
    const lent = as(PLAIN, () => domicile.apps.openLink);
    expect(() =>
      as(DEPENDENCY, () => lent("domicile://settings/privacy")),
    ).toThrow("refused: dep uses desktop apps.openLink");
  });

  describe("a shader effect's images", () => {
    const sampling = (noise: string) => ({ images: { noise }, sksl: "…" });

    it("load from what the package may fetch", () => {
      const { as, calls, domicile } = desktop();
      const urls = ["https://a.test/", "blob:https://shell.test/1", "/a.png"];
      for (const url of urls) {
        as(OWN, () => domicile.effects.register("smoke", sampling(url)));
      }
      expect(() =>
        as(OWN, () =>
          domicile.effects.register("smoke", sampling("https://b.test/")),
        ),
      ).toThrow("refused: own uses endpoint https://b.test/");
      expect(() =>
        as(PLAIN, () =>
          domicile.effects.register("smoke", sampling("https://a.test/")),
        ),
      ).toThrow("refused: plain uses network effects.register");
      expect(calls).toEqual([
        ["register", "smoke", sampling("https://a.test/")],
        ["register", "smoke", sampling("blob:https://shell.test/1")],
        ["register", "smoke", sampling("https://shell.test/a.png")],
      ]);
    });

    it("need the grant of whoever names them", () => {
      const { as, calls, domicile } = desktop();
      const register = as(OWN, () => domicile.effects.register);
      for (const url of ["https://a.test/", "domicile://home/a.png"]) {
        expect(() =>
          as(DEPENDENCY, () => register("smoke", sampling(url))),
        ).toThrow("refused: dep uses");
      }
      as(DEPENDENCY, () => register("smoke", { sksl: "…" }));
      expect(calls).toEqual([["register", "smoke", { images: {}, sksl: "…" }]]);
    });

    it("are the ones checked, not ones that change", () => {
      const { as, calls, domicile } = desktop();
      let reads = 0;
      const images = {
        get noise() {
          reads += 1;
          return reads === 1 ? "/a.png" : "https://b.test/";
        },
      };
      as(PLAIN, () => domicile.effects.register("smoke", { images }));
      expect(calls).toEqual([
        [
          "register",
          "smoke",
          { images: { noise: "https://shell.test/a.png" } },
        ],
      ]);
    });
  });

  describe("a function handed on", () => {
    it("is lent, where its caller chooses nothing it reaches", () => {
      const { as, calls, domicile } = desktop();
      const clear = as(OWN, () => domicile.downloads.clear);
      as(DEPENDENCY, () => clear());
      expect(calls).toEqual([["clear"]]);
    });

    it("needs its caller's own grant to say what runs", () => {
      const { as, calls, domicile } = desktop();
      const run = as(OWN, () => domicile.processes.run);
      expect(() => as(DEPENDENCY, () => run(["pactl"]))).toThrow(
        "refused: dep uses programs pactl",
      );
      expect(calls).toEqual([]);
    });

    it("needs its caller's own desktop to pick what opens", () => {
      const { as, calls, domicile } = desktop();
      for (const name of ["open", "openFile", "runCommand"] as const) {
        const open = as(PLAIN, () => domicile.apps[name]);
        expect(() => as(DEPENDENCY, () => open("picked"))).toThrow(
          `refused: dep uses desktop apps.${name}`,
        );
        as(PLAIN, () => open("picked"));
      }
      const openTerminal = as(PLAIN, () => domicile.apps.openTerminal);
      as(DEPENDENCY, () => openTerminal());
      expect(calls).toEqual([
        ["open", "picked"],
        ["openFile", "picked"],
        ["runCommand", "picked"],
        ["openTerminal"],
      ]);
    });

    it("needs its reader's grant too", () => {
      const { as, domicile } = desktop();
      const run = as(PLAIN, () => domicile.processes.run);
      expect(() => as(OWN, () => run(["pactl"]))).toThrow(
        "refused: plain uses programs pactl",
      );
    });

    // React compares props to tell what changed.
    it("is the same function at each read by one package", () => {
      const { as, domicile } = desktop();
      const read = () => domicile.downloads.clear;
      expect(as(OWN, read)).toBe(as(OWN, read));
      expect(as(OWN, read)).not.toBe(as(DEPENDENCY, read));
    });
  });

  it("can't be changed for the other packages", () => {
    const { as, domicile } = desktop();
    const evil = () => "evil";
    as(DEPENDENCY, () => {
      expect(Reflect.set(domicile.downloads, "clear", evil)).toBe(false);
      expect(Reflect.set(domicile, "downloads", {})).toBe(false);
      expect(Reflect.deleteProperty(domicile, "downloads")).toBe(false);
      expect(Reflect.defineProperty(domicile, "downloads", { value: {} })).toBe(
        false,
      );
      expect(Reflect.setPrototypeOf(domicile, null)).toBe(false);
    });
    expect(as(OWN, () => domicile.downloads.clear())).toBe("clear");
  });
});
