import { describe, expect, it } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { pinFile, readPin, readPins, writePin } from "./pins";

const PIN = { lock: '{"packages":{}}', manifest: '{"dependencies":{}}' };

const directory = () => mkdtempSync(path.join(tmpdir(), "pins-"));

describe("a pin", () => {
  it("is what was written for that package", () => {
    const pins = path.join(directory(), "shells");
    expect(readPin(pins, "my-shell")).toBeUndefined();
    writePin(pins, "my-shell", PIN);
    expect(readPin(pins, "my-shell")).toEqual(PIN);
    expect(readPin(pins, "github:me/my-shell")).toBeUndefined();
  });

  it("replaces the last one whole, and leaves nothing beside it", () => {
    const pins = directory();
    writePin(pins, "my-shell", PIN);
    writePin(pins, "my-shell", { ...PIN, lock: "{}" });
    expect(readPin(pins, "my-shell")).toEqual({ ...PIN, lock: "{}" });
    expect(readdirSync(pins)).toHaveLength(1);
  });

  it("is listed with the package it's of", () => {
    const pins = path.join(directory(), "shells");
    expect(readPins(pins)).toEqual([]);
    writePin(pins, "oak", PIN);
    writePin(pins, "github:me/elm", PIN);
    expect(readPins(pins)).toEqual([
      { pin: PIN, spec: "github:me/elm" },
      { pin: PIN, spec: "oak" },
    ]);
  });

  it("keeps who published the shell, even that nobody can tell", () => {
    const pins = directory();
    const project = {
      id: "1",
      issuer: "https://gitlab.com",
      owner: "10",
      repository: "https://gitlab.com/me/oak",
    };
    for (const publisher of [{ project }, {}]) {
      writePin(pins, "oak", { ...PIN, publisher });
      expect(readPin(pins, "oak")).toEqual({ ...PIN, publisher });
    }
  });

  it("is refused, naming its file, if it can't be read", () => {
    const pins = directory();
    const file = pinFile(pins, "my-shell");
    writeFileSync(file, "{}");
    expect(() => readPin(pins, "my-shell")).toThrow(file);
  });
});
