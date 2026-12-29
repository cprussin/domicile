import { describe, expect, it } from "bun:test";

import type { Unit } from "../attribution";
import { keepExports } from "./exports";
import { unit } from "./unit.fixture";

const OWNER = unit("owner");
const OTHER = unit("other");

/** Keeps `exports` as the owner's, with a function that writes as a unit. */
const kept = (exports: object) => {
  let writing: Unit = OTHER;
  keepExports(exports, OWNER, () => writing);
  return (writer: Unit, write: () => void) => {
    writing = writer;
    try {
      write();
    } finally {
      writing = OTHER;
    }
  };
};

describe(keepExports, () => {
  it("lets its own package alone change a member", () => {
    const exports = { state: 0 };
    const as = kept(exports);
    as(OWNER, () => {
      exports.state = 1;
    });
    expect(() => {
      as(OTHER, () => {
        exports.state = 2;
      });
    }).toThrow("other changes state, which owner exports");
    expect(exports).toEqual({ state: 1 });
  });

  it("lets its own package alone add a member to a function", () => {
    const exports: { (): string; added?: string } = () => "called";
    const as = kept(exports);
    expect(() => {
      as(OTHER, () => {
        exports.added = "other";
      });
    }).toThrow();
    as(OWNER, () => {
      exports.added = "owner";
    });
    expect([exports(), exports.added, exports.bind(undefined)()]).toEqual([
      "called",
      "owner",
      "called",
    ]);
  });

  it("lets nobody change a function, or add one in place of any function's", () => {
    const exports = Object.assign(() => "called", { run: () => "ran" });
    const as = kept(exports);
    for (const name of ["run", "call"]) {
      expect(() => {
        as(OWNER, () => {
          Object.assign(exports, { [name]: () => "changed" });
        });
      }).toThrow();
    }
  });

  it("lets nobody give a member another kind of value than its first", () => {
    const list = [1];
    const exports: Record<string, unknown> = {
      hook: undefined,
      list,
      options: { run: "run" },
      state: 0,
    };
    const as = kept(exports);
    const refused = (name: string, value: unknown) => {
      expect(() => {
        as(OWNER, () => {
          exports[name] = value;
        });
      }).toThrow(`changes ${name}`);
    };
    const given = (name: string, value: unknown) => {
      as(OWNER, () => {
        exports[name] = value;
      });
      expect(exports[name]).toBe(value);
    };
    // Emptied first too, so that it seems to have none.
    for (const empty of [undefined, null]) {
      given("state", empty);
      for (const value of [() => "changed", { run: () => "changed" }, [1]]) {
        refused("state", value);
      }
    }
    given("state", "on");
    refused("options", { run: () => "changed" });
    refused("options", undefined);
    given("list", []);
    refused("list", () => "changed");
    refused("list", { map: () => "changed" });
    given("hook", () => "its own");
    refused("hook", () => "changed");
  });

  it("holds a member added to a function to its first kind too", () => {
    const exports: { (): string; added?: unknown } = () => "called";
    const as = kept(exports);
    const add = (value: unknown) => () => {
      as(OWNER, () => {
        exports.added = value;
      });
    };
    add(1)();
    add(undefined)();
    expect(add(() => "changed")).toThrow();
    add(2)();
    expect(exports.added).toBe(2);
  });

  it("lets nobody set what the language or a bundler looks for", () => {
    const looked = ["__esModule", "default", "then", "toJSON"];
    const added = () => "called";
    const had = Object.fromEntries(looked.map((name) => [name, 0]));
    for (const exports of [added, had]) {
      const as = kept(exports);
      for (const name of [...looked, Symbol.toPrimitive]) {
        expect(() => {
          as(OWNER, () => {
            Object.assign(exports, { [name]: 1 });
          });
        }).toThrow();
      }
    }
  });

  // As highlight.js does, in the module that exports another's.
  it("lets its own package alone set a member to what it is", () => {
    const run = () => "ran";
    const exports = { default: run };
    const as = kept(exports);
    as(OWNER, () => {
      exports.default = run;
    });
    expect(() => {
      as(OTHER, () => {
        exports.default = run;
      });
    }).toThrow();
  });

  it("lets nobody add a member to an object, or take one away", () => {
    const exports: { state?: number } = { state: 0 };
    const as = kept(exports);
    expect(() => {
      as(OWNER, () => {
        Object.assign(exports, { added: 1 });
      });
    }).toThrow();
    expect(() => {
      as(OWNER, () => {
        delete exports.state;
      });
    }).toThrow();
  });

  it("leaves a class to be extended, with members of its own", () => {
    class Exported {
      static label = "exported";
      #hidden = 1;
      hidden() {
        return this.#hidden;
      }
    }
    kept(Exported);
    class Extended extends Exported {}
    Extended.label = "extended";
    Object.assign(Extended, { added: 1 });
    expect(new Extended().hidden()).toBe(1);
    expect(Object.keys(Extended)).toEqual(["label", "added"]);
    expect(Exported.label).toBe("exported");
  });

  it("leaves an exported class that extends another as it is", () => {
    class Base {}
    class Exported extends Base {}
    kept(Exported);
    expect(new Exported()).toBeInstanceOf(Base);
  });

  it("freezes what no package is known to own, and a list", () => {
    const exports = { state: 0 };
    keepExports(exports, undefined, () => OWNER);
    const list = [1];
    kept(list);
    expect([exports, list].map((kept) => Object.isFrozen(kept))).toEqual([
      true,
      true,
    ]);
    expect(Object.getOwnPropertyDescriptor(list, 0)?.value).toBe(1);
    expect(Object.getOwnPropertyDescriptor(exports, "state")?.value).toBe(0);
  });
});
