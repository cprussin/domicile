import { expect, it } from "bun:test";

import { siteGallery } from "./gallery";

const answering = (response: Response) =>
  (() => Promise.resolve(response)) as unknown as typeof fetch;

it("reads the site's index", async () => {
  const index = { held: [], shells: [], takenDown: [] };
  expect(await siteGallery(answering(Response.json(index)))).toEqual(index);
});

it("fails when the site does, or answers something else", () => {
  expect(
    siteGallery(answering(new Response("", { status: 502 }))),
  ).rejects.toThrow("domicile-desktop.com answered 502");
  expect(siteGallery(answering(Response.json({})))).rejects.toThrow();
});
