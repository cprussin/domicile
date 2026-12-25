import { describe, expect, it } from "bun:test";

import { line, Step } from "./progress";
import { PublisherChange } from "./publisher-change";

const PINE = {
  id: "1",
  issuer: "https://token.actions.githubusercontent.com",
  owner: "10",
  repository: "https://github.com/oak/pine",
};

describe("line", () => {
  it("writes each step as the JSON `domicile` reads", () => {
    expect(line(Step.Resolving())).toBe('{"step":"resolving"}');
    expect(line(Step.Installing(["zod"]))).toBe(
      '{"packages":["zod"],"step":"installing"}',
    );
    expect(line(Step.Bundling())).toBe('{"step":"bundling"}');
    expect(
      line(
        Step.Built({
          cached: true,
          module: "shell.js",
          origins: ["https://api.example.com"],
          root: "/c/k",
          shell: {
            name: "harbor",
            permissions: ["sound"],
            publisher: { project: PINE },
            reasons: { sound: "For the volume keys" },
            sites: [],
            spec: "my-shell",
          },
        }),
      ),
    ).toBe(
      '{"cached":true,"module":"shell.js","origins":["https://api.example.com"],"package":{"name":"harbor","permissions":["sound"],"publisher":{"repository":"https://github.com/oak/pine"},"reasons":{"sound":"For the volume keys"},"sites":[],"spec":"my-shell"},"root":"/c/k","step":"built"}',
    );
    expect(line(Step.Evaluated("/c/k.json", true, false))).toBe(
      '{"cached":false,"config":"/c/k.json","shell":true,"step":"evaluated"}',
    );
    expect(
      line(
        Step.Serving({
          module: "domicile-dev-shell.js",
          origins: [],
          shell: {
            name: undefined,
            permissions: undefined,
            reasons: {},
            sites: [],
            spec: "/desk",
          },
          socket: "/run/d.sock",
        }),
      ),
    ).toBe(
      '{"module":"domicile-dev-shell.js","origins":[],"package":{"reasons":{},"sites":[],"spec":"/desk"},"socket":"/run/d.sock","step":"serving"}',
    );
    expect(
      line(
        Step.Installed({
          name: "oak",
          published: undefined,
          publisher: { project: undefined },
          version: "1.0.0",
        }),
      ),
    ).toBe(
      '{"name":"oak","publisher":{},"step":"installed","version":"1.0.0"}',
    );
    expect(
      line(
        Step.Current("oak", "1.0.0", { age: "a day old", version: "2.0.0" }),
      ),
    ).toBe(
      '{"spec":"oak","step":"current","version":"1.0.0","waiting":{"age":"a day old","version":"2.0.0"}}',
    );
    expect(line(Step.Looking())).toBe('{"step":"looking"}');
    expect(line(Step.Updated())).toBe('{"step":"updated"}');
    expect(line(Step.Kept())).toBe('{"step":"kept"}');
    expect(line(Step.Listed("oak", "1.0.0", "2.0.0"))).toBe(
      '{"from":"1.0.0","spec":"oak","step":"listed","to":"2.0.0"}',
    );
    expect(line(Step.Unlisted("oak", "1.0.0", "no"))).toBe(
      '{"from":"1.0.0","spec":"oak","step":"listed","why":"no"}',
    );
    expect(line(Step.Failed("no"))).toBe('{"step":"failed","why":"no"}');
  });

  it("leaves out what a terminal would act on in a name a package chose", () => {
    expect(line(Step.Failed("no \u001b]0;x\u0007"))).toBe(
      '{"step":"failed","why":"no ]0;x"}',
    );
    expect(line(Step.Installing(["a\u001b[2J"]))).toBe(
      '{"packages":["a[2J"],"step":"installing"}',
    );
  });

  it("writes how an update's publisher compares", () => {
    const written = (publisher: PublisherChange | undefined): unknown =>
      JSON.parse(
        line(
          Step.Update({
            changes: "/c.diff",
            files: {
              packages: { added: 0, changed: 0, removed: 0 },
              shell: { added: 0, changed: 0, removed: 0 },
            },
            from: "1.0.0",
            name: "oak",
            packages: [],
            published: undefined,
            publisher,
            spec: "oak",
            to: "1.1.0",
            unreadable: [],
            waiting: undefined,
          }),
        ),
      );
    for (const [change, wire] of [
      [PublisherChange.Found("b"), { change: "found", to: "b" }],
      [PublisherChange.Lost("a"), { change: "lost", from: "a" }],
      [
        PublisherChange.Other("a", "b"),
        { change: "other", from: "a", to: "b" },
      ],
      [PublisherChange.Same("b"), { change: "same", to: "b" }],
      [PublisherChange.Unknown(), { change: "unknown" }],
    ] as const) {
      expect(written(change)).toMatchObject({ publisher: wire });
    }
    expect(written(undefined)).not.toHaveProperty("publisher");
  });
});
