import { describe, expect, it, mock } from "bun:test";

import type { OptionRow } from "./option-row";
import { ControlKind } from "./option-row";
import { saveRows } from "./save-options";
import type { SaveSettings } from "./settings";
import { DOCUMENT } from "./settings";

const rowsFor = (save: Partial<SaveSettings> = {}) => {
  const change = mock();
  const rows = saveRows({ ...DOCUMENT.save, ...save }, change, {
    on: true,
    onChange: mock(),
  });
  return {
    change,
    row: (id: string): OptionRow | undefined =>
      rows.find((one) => one.id === id),
    rows,
  };
};

describe("saveRows", () => {
  it("shows only the format until a fold is opened", () => {
    const { rows } = rowsFor();
    expect(
      rows.filter(({ fold }) => fold === undefined).map(({ id }) => id),
    ).toEqual(["format"]);
  });

  it("changes a setting", () => {
    const { change, row } = rowsFor();
    const control = row("format")?.control;
    if (control?.kind === ControlKind.Pick) {
      control.onChange("tiff");
    }
    expect(change).toHaveBeenCalledWith({ format: "tiff" });
  });

  it("takes only whole numbers for the quality and the first number", () => {
    const { row } = rowsFor();
    expect(row("quality")?.control).toMatchObject({ step: 1 });
    expect(row("first-number")?.control).toMatchObject({ step: 1 });
  });

  it("lists what a PDF can have", () => {
    const { row } = rowsFor();
    for (const id of [
      "archive",
      "author",
      "compression",
      "language",
      "one-file",
      "password",
      "read-text",
      "shrink",
      "title",
    ]) {
      expect(row(id)).toBeDefined();
    }
    expect(row("save-deep")).toBeUndefined();
  });

  it("leaves out what a format can't have", () => {
    const { row } = rowsFor({ format: "jpeg" });
    expect(row("quality")).toBeDefined();
    expect(row("one-file")).toBeUndefined();
    expect(row("password")).toBeUndefined();
    expect(row("read-text")).toBeUndefined();
    expect(rowsFor({ format: "text" }).row("language")).toBeDefined();
    expect(rowsFor({ readText: false }).row("language")).toBeUndefined();
  });

  it("refuses a password on PDF/A", () => {
    expect(rowsFor({ archive: true }).row("password")).toMatchObject({
      disabled: true,
    });
  });
});
