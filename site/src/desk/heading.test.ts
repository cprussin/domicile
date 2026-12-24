import { expect, test } from "bun:test";

import { heading } from "./heading";

const clock = () => {
  let at = 0;
  return { now: () => at, pass: (ms: number) => (at += ms) };
};

test("takes every chapter shown when the tour asked for none", () => {
  const time = clock();
  const where = heading(time.now);

  expect(where.shown(2)).toBe(true);
  expect(where.shown(0)).toBe(true);
});

test("ignores the chapters left behind until the one asked for lands", () => {
  const time = clock();
  const where = heading(time.now);

  where.go(3);
  expect(where.shown(1)).toBe(false);
  expect(where.shown(2)).toBe(false);
  expect(where.shown(3)).toBe(true);
  expect(where.shown(1)).toBe(true);
});

test("follows the desk again once a move takes too long to land", () => {
  const time = clock();
  const where = heading(time.now);

  where.go(3);
  time.pass(1500);

  expect(where.shown(1)).toBe(true);
});

test("once a move fails to land, gives the chapter the desk is really on", () => {
  const time = clock();
  const where = heading(time.now);
  where.shown(0);

  where.go(1);
  expect(where.landed()).toBeUndefined();
  time.pass(1500);

  expect(where.landed()).toBe(0);
  expect(where.landed()).toBeUndefined();
});

test("remembers where the desk went while the tour wasn't listening", () => {
  const time = clock();
  const where = heading(time.now);
  where.shown(0);

  where.go(0);
  expect(where.shown(3)).toBe(false);
  time.pass(1500);

  expect(where.landed()).toBe(3);
});

test("has nothing to correct once the move lands", () => {
  const time = clock();
  const where = heading(time.now);

  where.go(2);
  where.shown(2);
  time.pass(1500);

  expect(where.landed()).toBeUndefined();
});
