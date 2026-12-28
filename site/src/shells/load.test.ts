import { expect, test } from "bun:test";

import { LISTINGS_URL, loadGallery, PICTURES_URL } from "./load";

const registry = {
  provenance: () => Promise.resolve(undefined),
  published: () => Promise.resolve(undefined),
  tarball: () => Promise.resolve(undefined),
};

const answering = (listings: Response, pictures = Response.json({})) => {
  const asked: string[] = [];
  return {
    asked,
    fetcher: ((url: string) => {
      asked.push(url);
      return Promise.resolve(url === PICTURES_URL ? pictures : listings);
    }) as unknown as typeof fetch,
  };
};

test("reads the listings and pictures on main, not the ones this site was built from", async () => {
  const { asked, fetcher } = answering(
    Response.json([
      {
        about: "A dock on the left.",
        layouts: ["floating"],
        name: "Harbor",
        package: "harbor-shell",
        permissions: [],
        read: "2.4.0",
        repository: "https://github.com/harbor-desktop/harbor-shell",
      },
    ]),
  );
  const { held } = await loadGallery(fetcher, registry);
  expect(asked).toEqual([LISTINGS_URL, PICTURES_URL]);
  expect(held.map(({ why }) => why)).toEqual(["isn't on npm"]);
});

test("fails when GitHub does, so the last index stays", () => {
  const { fetcher } = answering(new Response("", { status: 500 }));
  expect(loadGallery(fetcher, registry)).rejects.toThrow("GitHub answered 500");
});

test("fails without its pictures too, so they don't go blank", () => {
  const { fetcher } = answering(
    Response.json([]),
    new Response("", { status: 500 }),
  );
  expect(loadGallery(fetcher, registry)).rejects.toThrow("GitHub answered 500");
});
