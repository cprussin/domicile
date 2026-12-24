import { describe, expect, it } from "bun:test";

import type { Documents, Page } from "./documents";
import type { Naming } from "./file-names";
import { documentNames, isOneFile, plannedFiles, What } from "./file-names";
import type { SaveSettings } from "./settings";
import { DOCUMENT } from "./settings";

const page = (id: string): Page => ({
  dpi: 300,
  height: 10,
  id,
  path: `/pages/${id}.png`,
  turned: 0,
  width: 10,
});

const document = (id: string, pages: string, name?: string) => ({
  id,
  name,
  pages: [...pages].map(page),
});

const naming = (save: Partial<SaveSettings> = {}): Naming => ({
  firstLine: ({ id }) => (id === "a" ? "Harbor Hardware" : undefined),
  now: new Date(2026, 11, 22, 9, 5),
  save: { ...DOCUMENT.save, ...save },
});

const names = (
  documents: Documents,
  save: Partial<SaveSettings> = {},
  what: What = What.Everything(),
) => plannedFiles(documents, what, naming(save)).map(({ name }) => name);

describe("plannedFiles", () => {
  it("names a new document by the date", () => {
    expect(names([document("1", "ab")])).toEqual(["2026-12-22 Scan.pdf"]);
  });

  it("numbers files that would have the same name", () => {
    const documents = [
      document("1", "a"),
      document("2", "b", "Lease"),
      document("3", "c"),
    ];
    expect(names(documents)).toEqual([
      "2026-12-22 Scan 1.pdf",
      "Lease.pdf",
      "2026-12-22 Scan 2.pdf",
    ]);
    expect(names(documents, { digits: 3, firstNumber: 9 })).toEqual([
      "2026-12-22 Scan 009.pdf",
      "Lease.pdf",
      "2026-12-22 Scan 010.pdf",
    ]);
  });

  it("gives no two files one name", () => {
    expect(
      names([
        document("1", "a", "A"),
        document("2", "b", "A"),
        document("3", "c", "A 1"),
      ]),
    ).toEqual(["A 2.pdf", "A 3.pdf", "A 1.pdf"]);
    const long = "é".repeat(300);
    expect(
      new Set(
        names([
          document("1", "a", `${long}1`),
          document("2", "b", `${long}2`),
          document("3", "c", long),
        ]),
      ).size,
    ).toBe(3);
    expect(
      new Set(
        plannedFiles(
          [document("1", "a"), document("2", "b")],
          What.Everything(),
          {
            ...naming({ name: "{first line} {number}" }),
            firstLine: () => long,
          },
        ).map(({ name }) => name),
      ).size,
    ).toBe(2);
  });

  it("puts the number where the name asks for it", () => {
    expect(names([document("1", "a")], { name: "{number} of {time}" })).toEqual(
      ["1 of 09.05.pdf"],
    );
  });

  it("names by the first line, once it is read", () => {
    const save = { name: "{date} {first line}" };
    expect(names([document("1", "a")], save)).toEqual([
      "2026-12-22 Harbor Hardware.pdf",
    ]);
    expect(names([document("1", "b")], save)).toEqual(["2026-12-22.pdf"]);
    expect(names([document("1", "b")], { name: "{first line}" })).toEqual([
      "Scan.pdf",
    ]);
  });

  it("gives each picture a file of its own", () => {
    const save = { format: "jpeg", name: "Photo" } as const;
    expect(names([document("1", "ab"), document("2", "c")], save)).toEqual([
      "Photo 1.jpg",
      "Photo 2.jpg",
      "Photo 3.jpg",
    ]);
  });

  it("saves one document", () => {
    expect(
      names(
        [document("1", "a", "One"), document("2", "b", "Two")],
        {},
        What.Document("2"),
      ),
    ).toEqual(["Two.pdf"]);
  });

  it("saves some pages as part of their document", () => {
    const documents = [document("1", "abc", "Lease"), document("2", "d")];
    const files = plannedFiles(
      documents,
      What.Pages(new Set(["b", "c"])),
      naming(),
    );
    expect(files.map(({ name }) => name)).toEqual(["Lease, part.pdf"]);
    expect(files[0]?.pages.map(({ id }) => id)).toEqual(["b", "c"]);
    expect(
      names(documents, { oneFile: false }, What.Pages(new Set(["b", "c"]))),
    ).toEqual(["Lease 1.pdf", "Lease 2.pdf"]);
    expect(names(documents, {}, What.Pages(new Set()))).toEqual([]);
  });

  it("keeps names a file can have", () => {
    expect(names([document("1", "a", "../a/b\n")])).toEqual(["-a-b.pdf"]);
    expect(names([document("1", "a", "...")])).toEqual(["Scan.pdf"]);
    const [long = ""] = names([document("1", "a", "é".repeat(300))]);
    expect(new TextEncoder().encode(long).length).toBeLessThan(255);
  });
});

describe("documentNames", () => {
  it("is the user's, else the one the file gets", () => {
    const named = documentNames(
      [document("1", "a"), document("2", "b", "Lease "), document("3", "c")],
      naming(),
    );
    expect([...named.values()]).toEqual([
      "2026-12-22 Scan 1",
      "Lease ",
      "2026-12-22 Scan 2",
    ]);
  });
});

describe("isOneFile", () => {
  it("needs a format that holds pages", () => {
    expect(isOneFile({ ...DOCUMENT.save, format: "tiff" })).toBeTrue();
    expect(isOneFile({ ...DOCUMENT.save, format: "png" })).toBeFalse();
    expect(isOneFile({ ...DOCUMENT.save, oneFile: false })).toBeFalse();
  });
});
