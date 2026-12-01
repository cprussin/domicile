import { describe, expect, it } from "bun:test";

import { useFindings, useMap } from "./capability-findings";

const ROOTS = ["platform/agents/mcp", "shells/manganese/clock"];

describe("useMap", () => {
  it("lists each package's uses, keeping each why, and a name built at run time by file", () => {
    expect(
      useMap(
        [
          {
            line: 'Command::new("curl")',
            path: "platform/agents/mcp/src/a.rs",
          },
          {
            line: "Command::new(program)",
            path: "platform/agents/mcp/src/a.rs",
          },
          {
            line: "Command::new(other)",
            path: "platform/agents/mcp/src/a.rs",
          },
          {
            line: "use std::net::TcpListener;",
            path: "platform/agents/mcp/src/b.rs",
          },
          {
            line: "const now = Date.now();",
            path: "shells/manganese/clock/src/a.ts",
          },
        ],
        ROOTS,
        {
          "platform/agents/mcp": {
            network: "It serves agents.",
            programs: { curl: { why: "It asks a server." } },
          },
        },
      ),
    ).toEqual({
      "platform/agents/mcp": {
        network: "It serves agents.",
        programs: {
          "{}": { files: { "src/a.rs": 2 }, why: "" },
          curl: { why: "It asks a server." },
        },
      },
    });
  });
});

describe("useFindings", () => {
  it("flags a use its package's policy does not list, once per file and use", () => {
    expect(
      useFindings(
        [
          { line: "fetch(a)", path: "shells/manganese/clock/src/a.ts" },
          { line: "fetch(b)", path: "shells/manganese/clock/src/a.ts" },
          {
            line: "use std::net::UdpSocket;",
            path: "platform/agents/mcp/src/c.rs",
          },
          {
            line: 'std::process::Command::new("curl")',
            path: "platform/agents/mcp/src/c.rs",
          },
          {
            line: 'let v = std::env::var("HOME");',
            path: "platform/agents/mcp/src/c.rs",
          },
        ],
        ROOTS,
        {
          "platform/agents/mcp": {
            env: { HOME: { why: "It finds the config." } },
            network: "It serves agents.",
          },
        },
      ).map((f) => `${f.rule} ${f.path} ${f.why}`),
    ).toEqual([
      "new-network shells/manganese/clock/src/a.ts shells/manganese/clock/src/a.ts uses the network, which shells/manganese/clock's policy does not list.",
      "new-program platform/agents/mcp/src/c.rs platform/agents/mcp/src/c.rs uses the program `curl`, which platform/agents/mcp's policy does not list.",
    ]);
  });

  it("holds a name built at run time to the files its entry lists", () => {
    const policy = {
      "platform/agents/mcp": {
        env: {
          "{}": { files: { "src/a.rs": 1 }, why: "Its helpers' reader." },
        },
      },
    };
    const line = "let v = std::env::var(name).ok();";
    expect(
      useFindings(
        [
          { line, path: "platform/agents/mcp/src/a.rs" },
          { line, path: "platform/agents/mcp/src/b.rs" },
        ],
        ROOTS,
        policy,
      ).map((f) => `${f.rule} ${f.path}`),
    ).toEqual(["new-env platform/agents/mcp/src/b.rs"]);
  });

  it("holds an eval to its exact text and file", () => {
    const line = "new Function(source)();";
    const policy = {
      "shells/manganese/clock": {
        eval: { [line]: { files: { "src/a.ts": 1 }, why: "A test." } },
      },
    };
    expect(
      useFindings(
        [
          { line, path: "shells/manganese/clock/src/a.ts" },
          {
            line: "new Function(other)();",
            path: "shells/manganese/clock/src/a.ts",
          },
          { line, path: "shells/manganese/clock/src/b.ts" },
        ],
        ROOTS,
        policy,
      ).map((f) => `${f.rule} ${f.path} ${f.subject}`),
    ).toEqual([
      "new-eval shells/manganese/clock/src/a.ts shells/manganese/clock eval new Function(other)();",
      "new-eval shells/manganese/clock/src/b.ts shells/manganese/clock eval new Function(source)();",
    ]);
  });
});
