import { describe, expect, it } from "bun:test";

import { UNKNOWN } from "./publisher";
import { PublisherChange, publisherChange } from "./publisher-change";

const PINE = {
  project: {
    id: "1",
    issuer: "https://token.actions.githubusercontent.com",
    owner: "10",
    repository: "https://github.com/oak/pine",
  },
};

const renamed = (project: Partial<typeof PINE.project>) => ({
  project: { ...PINE.project, ...project },
});

describe("publisherChange", () => {
  it("is nothing for a shell from the address the user named", () => {
    expect(publisherChange(UNKNOWN, undefined)).toBeUndefined();
  });

  it("is the same project, even by another name", () => {
    const now = renamed({ repository: "https://github.com/oak/fir" });
    expect(publisherChange(PINE, now)).toEqual(
      PublisherChange.Same("https://github.com/oak/fir"),
    );
  });

  it("is another project when its host says so, even by the same name", () => {
    for (const other of [
      { id: "2" },
      { owner: "11" },
      { issuer: "https://gitlab.com" },
    ]) {
      expect(publisherChange(PINE, renamed(other))).toEqual(
        PublisherChange.Other(PINE.project.repository, PINE.project.repository),
      );
    }
  });

  it("says that nobody can tell any more", () => {
    expect(publisherChange(PINE, UNKNOWN)).toEqual(
      PublisherChange.Lost(PINE.project.repository),
    );
  });

  it("says that nobody can tell, as before", () => {
    expect(publisherChange(UNKNOWN, UNKNOWN)).toEqual(
      PublisherChange.Unknown(),
    );
  });

  it("is the first project known", () => {
    for (const from of [UNKNOWN, undefined]) {
      expect(publisherChange(from, PINE)).toEqual(
        PublisherChange.Found(PINE.project.repository),
      );
    }
  });
});
