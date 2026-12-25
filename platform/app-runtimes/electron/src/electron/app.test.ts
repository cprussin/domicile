import { describe, expect, it } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { electronPaths } from "../paths.ts";
import type { AppOptions } from "./app.ts";
import { createApp } from "./app.ts";

const paths = electronPaths({
  env: {},
  execPath: "/bin/bun",
  home: "/home/me",
  productName: "Claude",
  temp: "/tmp",
  userDirs: undefined,
});

const make = (
  exit: (code: number) => void = () => undefined,
  argv: readonly string[] = ["electron"],
  options: Partial<AppOptions> = {},
) =>
  createApp({
    appPath: "/cache/x/resources/app.asar",
    argv: () => argv,
    exit,
    paths,
    ...options,
    pkg: {
      appId: "com.anthropic.Claude",
      esm: false,
      main: "/cache/x/resources/app.asar/main.js",
      name: "@ant/desktop",
      productName: "Claude",
      version: "5.1.0",
    },
  });

describe(createApp, () => {
  describe("identity", () => {
    it("answers the app's name, version and path from its package", () => {
      const { app } = make();

      expect(app.name).toBe("Claude");
      expect(app.getName()).toBe("Claude");
      expect(app.getVersion()).toBe("5.1.0");
      expect(app.getAppPath()).toBe("/cache/x/resources/app.asar");
      expect(app.isPackaged).toBe(true);
    });

    it("takes a new name", () => {
      const { app } = make();
      app.setName("Claude Dev");

      expect(app.name).toBe("Claude Dev");
      app.name = "Other";
      expect(app.getName()).toBe("Other");
    });
  });

  it("takes a new version, as Electron does, and has the user agent follow it", () => {
    const { app, hooks } = make();
    let renamed = 0;
    hooks.userAgentFallback = {
      get: () => "",
      renamed: () => {
        renamed += 1;
      },
      set: () => undefined,
    };

    app.setVersion("6.0.0");

    expect(app.getVersion()).toBe("6.0.0");
    expect(renamed).toBe(1);
  });

  it("refuses a proxy it would not use", async () => {
    const { app } = make();

    await expect(app.setProxy({ mode: "direct" })).resolves.toBeUndefined();
    await expect(app.setProxy({ proxyRules: "a.test:8080" })).rejects.toThrow(
      "no proxy",
    );
  });

  it("shows its about panel, with what the app set", () => {
    const { app, hooks } = make();
    const shown: unknown[] = [];
    hooks.showAbout = (box) => shown.push(box);

    app.setAboutPanelOptions({ copyright: "© 2026" });
    app.showAboutPanel();

    expect(shown).toMatchObject([
      { detail: "Version 5.1.0\n© 2026", message: "Claude" },
    ]);
  });

  describe("paths", () => {
    it("makes the crash and logs folders as the app asks for them, as Electron does", () => {
      const { app } = make();
      const home = mkdtempSync(join(tmpdir(), "electron-app-paths-"));
      for (const name of ["crashDumps", "logs", "userData"]) {
        app.setPath(name, join(home, name));
        app.getPath(name);
      }

      expect(readdirSync(home).sort()).toEqual(["crashDumps", "logs"]);
      rmSync(home, { recursive: true });
    });

    it("answers and overrides paths, and throws on a name Electron doesn't know", () => {
      const { app } = make();

      expect(app.getPath("userData")).toBe("/home/me/.config/Claude");
      app.setPath("userData", "/elsewhere");
      expect(app.getPath("userData")).toBe("/elsewhere");
      expect(() => app.getPath("nowhere")).toThrow(
        "Failed to get 'nowhere' path",
      );
    });
  });

  describe("lifecycle", () => {
    it("is ready once the host says so, and says so", async () => {
      const { app, markReady } = make();
      const heard = new Promise((resolve) => app.once("ready", resolve));

      expect(app.isReady()).toBe(false);
      markReady();
      await app.whenReady();
      await heard;
      expect(app.isReady()).toBe(true);
    });

    it("says will-finish-launching, then each session made so far, then ready", () => {
      const { app, markReady, sessionCreated } = make();
      const heard: unknown[] = [];
      for (const name of ["will-finish-launching", "ready"]) {
        app.on(name, () => heard.push(name));
      }
      app.on("session-created", (session: unknown) => heard.push(session));

      sessionCreated("default");
      markReady();
      sessionCreated("persist:other");

      expect(heard).toEqual([
        "will-finish-launching",
        "default",
        "ready",
        "persist:other",
      ]);
    });

    it("says the engine learned more of its GPU", async () => {
      const { app, gpuInfoUpdated } = make();
      const heard = new Promise((resolve) =>
        app.once("gpu-info-update", (...args: unknown[]) => resolve(args)),
      );

      gpuInfoUpdated();

      expect(await heard).toEqual([]);
    });

    it("says a child process went, with what Electron says of it", async () => {
      const { app, childProcessGone } = make();
      const details = {
        exitCode: 9,
        name: "Node Utility Process",
        reason: "killed",
        serviceName: "Node Utility Process",
        type: "Utility",
      } as const;
      const heard = new Promise((resolve) =>
        app.once("child-process-gone", (_event, gone) => resolve(gone)),
      );

      childProcessGone(details);

      expect(await heard).toBe(details);
    });

    it("quits after before-quit, will-quit and quit", async () => {
      const heard: string[] = [];
      const exited = new Promise<number>((resolve) => {
        const { app } = make(resolve);
        for (const name of ["before-quit", "will-quit", "quit"]) {
          app.on(name, () => heard.push(name));
        }
        app.quit();
      });

      expect(await exited).toBe(0);
      expect(heard).toEqual(["before-quit", "will-quit", "quit"]);
    });

    it("stays up when will-quit is prevented, and quits when asked again", () => {
      const exits: number[] = [];
      const { app } = make((code) => exits.push(code));
      const heard: string[] = [];
      app.on("quit", () => heard.push("quit"));
      app.once("will-quit", (event: { preventDefault: () => void }) => {
        event.preventDefault();
      });

      app.quit();
      expect({ exits, heard }).toEqual({ exits: [], heard: [] });
      app.quit();

      expect({ exits, heard }).toEqual({ exits: [0], heard: ["quit"] });
    });

    it("quits when asked again after a will-quit listener throws", () => {
      const exits: number[] = [];
      const { app } = make((code) => exits.push(code));
      app.once("will-quit", () => {
        throw new Error("the app's listener failed");
      });

      expect(() => app.quit()).toThrow("the app's listener failed");
      app.quit();

      expect(exits).toEqual([0]);
    });

    it("exits when a quit listener throws, once its throw is heard", async () => {
      const exited = Promise.withResolvers<number>();
      const { app } = make(exited.resolve);
      app.on("quit", () => {
        throw new Error("the app's listener failed");
      });

      expect(() => app.quit()).toThrow("the app's listener failed");

      expect(await exited.promise).toBe(0);
    });

    it("is ready when a listener for what comes first throws", () => {
      const thrown: unknown[] = [];
      const { app, markReady, sessionCreated } = make(undefined, undefined, {
        rethrow: (error) => thrown.push(error),
      });
      const failure = new Error("the app's listener failed");
      const heard: string[] = [];
      for (const name of ["will-finish-launching", "session-created"]) {
        app.on(name, () => {
          throw failure;
        });
      }
      app.on("ready", () => heard.push("ready"));

      sessionCreated("default");
      markReady();

      expect(heard).toEqual(["ready"]);
      expect(thrown).toEqual([failure, failure]);
    });

    it("stays up when before-quit is prevented", () => {
      const exits: number[] = [];
      const { app } = make((code) => exits.push(code));
      app.on("before-quit", (event: { preventDefault: () => void }) =>
        event.preventDefault(),
      );
      app.quit();

      expect(exits).toEqual([]);
    });

    it("exits at once with the code given", () => {
      const exits: number[] = [];
      const { app } = make((code) => exits.push(code));
      app.exit(3);

      expect(exits).toEqual([3]);
    });
  });

  describe("command line", () => {
    it("keeps the switches the app appends", () => {
      const { app } = make();
      app.commandLine.appendSwitch("enable-features", "Foo");
      app.commandLine.appendSwitch("no-sandbox");

      expect(app.commandLine.hasSwitch("no-sandbox")).toBe(true);
      expect(app.commandLine.getSwitchValue("enable-features")).toBe("Foo");
      expect(app.commandLine.getSwitchValue("missing")).toBe("");
      app.commandLine.removeSwitch("no-sandbox");
      expect(app.commandLine.hasSwitch("no-sandbox")).toBe(false);
    });

    it("has the switches the app was started with, as Chromium's does", () => {
      const { app } = make(undefined, [
        "electron",
        "--password-store=gnome-libsecret",
        "--hidden",
        "file.txt",
      ]);
      expect(app.commandLine.getSwitchValue("password-store")).toBe(
        "gnome-libsecret",
      );
      expect(app.commandLine.hasSwitch("hidden")).toBe(true);
      expect(app.commandLine.hasSwitch("file.txt")).toBe(false);
    });
  });
});
