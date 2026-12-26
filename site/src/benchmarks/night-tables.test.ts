import { expect, test } from "bun:test";

import type { Table } from "./night-tables";
import { groupsOf, NIGHT_TABLES, rowOf, workloadsOf } from "./night-tables";

const table = (title: string, workloads: string[]): Table => ({
  note: "",
  rows: workloads.map((workload) =>
    rowOf(["domicile", workload, 1, 1, 1, "s", ""]),
  ),
  title,
});

test("reads every table of the night", () => {
  expect(NIGHT_TABLES.tables.length).toBeGreaterThan(0);
  expect(NIGHT_TABLES.tables.every(({ rows }) => rows.length > 0)).toBe(true);
});

test("no note carries another table's Markdown", () => {
  const notes = NIGHT_TABLES.tables.map(({ note }) => note);

  expect(notes.filter((note) => /^#|\n|\|/.test(note))).toEqual([]);
});

test("every note's code spans are closed and named once", () => {
  const notes = NIGHT_TABLES.tables.map(({ note }) => note.split("`"));

  expect(notes.filter((parts) => parts.length % 2 === 0)).toEqual([]);
  expect(
    notes
      .map((parts) => parts.filter((_, index) => index % 2 === 1))
      .filter((spans) => new Set(spans).size !== spans.length),
  ).toEqual([]);
});

test("refuses a row it can't read", () => {
  expect(() => rowOf(["kde", "rest", 1, 1, 1, "s", ""])).toThrow();
  expect(() => rowOf(["sway", "rest", "1", 1, 1, "s", ""])).toThrow();
});

test("orders workloads from the least open to the most, others after", () => {
  expect(
    workloadsOf(
      table("Memory", ["chat-web-and-editor", "web", "idle", "rest"]),
    ),
  ).toEqual(["rest", "web", "chat-web-and-editor", "idle"]);
});

test("puts each table in one section, the rest under More", () => {
  const groups = groupsOf([
    table("Browser: start", ["web"]),
    table("Memory in use", ["rest"]),
    table("Peak memory in use", ["rest"]),
    table("Something new", ["rest"]),
  ]);

  expect(
    groups.map(({ id, tables }) => [id, tables.map(({ title }) => title)]),
  ).toEqual([
    ["speed", ["Browser: start"]],
    ["memory", ["Memory in use", "Peak memory in use"]],
    ["more", ["Something new"]],
  ]);
});
