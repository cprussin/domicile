import { describe, expect, it } from "bun:test";

import { line, Step } from "./progress";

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
            reasons: { sound: "For the volume keys" },
            spec: "my-shell",
          },
        }),
      ),
    ).toBe(
      '{"cached":true,"module":"shell.js","origins":["https://api.example.com"],"package":{"name":"harbor","permissions":["sound"],"reasons":{"sound":"For the volume keys"},"spec":"my-shell"},"root":"/c/k","step":"built"}',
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
            spec: "/desk",
          },
          socket: "/run/d.sock",
        }),
      ),
    ).toBe(
      '{"module":"domicile-dev-shell.js","origins":[],"package":{"reasons":{},"spec":"/desk"},"socket":"/run/d.sock","step":"serving"}',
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
});
