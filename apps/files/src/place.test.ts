import { describe, expect, it } from "bun:test";

import {
  crumbsOf,
  Place,
  parentOf,
  stepped,
  steps,
  trailFrom,
  visited,
} from "./place";

const HOME = "/home/me";

const ROOTS = [
  { name: "Home", path: HOME },
  { name: "Backup", path: `${HOME}/Backup` },
];

describe(crumbsOf, () => {
  it("starts at the nearest root", () => {
    expect(crumbsOf(`${HOME}/Backup/a`, ROOTS)).toEqual([
      { name: "Backup", path: `${HOME}/Backup` },
      { name: "a", path: `${HOME}/Backup/a` },
    ]);
  });

  it("starts at the home for a folder in it", () => {
    expect(crumbsOf("/home/me/Pictures/Lake", ROOTS)).toEqual([
      { name: "Home", path: "/home/me" },
      { name: "Pictures", path: "/home/me/Pictures" },
      { name: "Lake", path: "/home/me/Pictures/Lake" },
    ]);
    expect(crumbsOf(HOME, ROOTS)).toEqual([{ name: "Home", path: HOME }]);
  });

  it("starts at the computer for any other", () => {
    expect(crumbsOf("/home/meg", ROOTS)).toEqual([
      { name: "Computer", path: "/" },
      { name: "home", path: "/home" },
      { name: "meg", path: "/home/meg" },
    ]);
    expect(crumbsOf("/", ROOTS)).toEqual([{ name: "Computer", path: "/" }]);
  });
});

describe(parentOf, () => {
  it("gives the folder something is in, and none for the root", () => {
    expect(parentOf("/home/me")).toBe("/home");
    expect(parentOf("/home")).toBe("/");
    expect(parentOf("/")).toBeUndefined();
  });
});

describe(visited, () => {
  it("goes on from where it is, and drops what was ahead", () => {
    const home = trailFrom(Place.Folder(HOME));
    const trash = visited(home, Place.Trash());
    expect(trash.at).toEqual(Place.Trash());
    expect(steps(trash)).toEqual({ back: true, forward: false });

    const back = stepped(trash, -1);
    expect(back.at).toEqual(Place.Folder(HOME));
    expect(steps(back)).toEqual({ back: false, forward: true });
    expect(stepped(back, 1).at).toEqual(Place.Trash());

    const recent = visited(back, Place.Recent());
    expect(steps(recent)).toEqual({ back: true, forward: false });
  });

  it("stays put in the same place, and at either end", () => {
    const home = trailFrom(Place.Folder(HOME));
    expect(visited(home, Place.Folder(HOME))).toBe(home);
    expect(stepped(home, -1)).toBe(home);
    expect(stepped(home, 1)).toBe(home);
  });
});
