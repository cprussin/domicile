import { describe, expect, it } from "bun:test";
import type { VisitedPage } from "@domicile-desktop/sdk/desktop/browser";
import { act, renderHook } from "@testing-library/react";

import { useVisitedPages } from "./use-visited-pages";

const page = (title: string): VisitedPage => ({
  title,
  url: `https://${title}.example/`,
});

/** A history whose answers the test gives, in any order. */
const history = () => {
  const asked: {
    answer: (pages: readonly VisitedPage[]) => void;
    text: string;
  }[] = [];
  return {
    answer: async (at: number, pages: readonly VisitedPage[]) => {
      await act(async () => {
        asked[at]?.answer(pages);
        await Promise.resolve();
      });
    },
    asked,
    suggest: (text: string) =>
      new Promise<readonly VisitedPage[]>((answer) => {
        asked.push({ answer, text });
      }),
  };
};

describe("useVisitedPages", () => {
  it("asks before anything is typed, so the history is read by then", () => {
    const { asked, suggest } = history();
    renderHook(() => useVisitedPages(suggest, ""));

    expect(asked.map(({ text }) => text)).toStrictEqual([""]);
  });

  it("drops the answer to what is no longer typed", async () => {
    const { answer, suggest } = history();
    const { rerender, result } = renderHook(
      ({ text }) => useVisitedPages(suggest, text),
      { initialProps: { text: "a" } },
    );
    rerender({ text: "ad" });
    await answer(1, [page("ads")]);
    await answer(0, [page("apples")]);

    expect(result.current).toStrictEqual([page("ads")]);
  });

  it("drops one profile's pages as soon as another is asked", async () => {
    const work = history();
    const home = history();
    const { rerender, result } = renderHook(
      ({ suggest }) => useVisitedPages(suggest, "a"),
      { initialProps: { suggest: work.suggest } },
    );
    await work.answer(0, [page("ads")]);
    expect(result.current).toStrictEqual([page("ads")]);

    rerender({ suggest: home.suggest });

    expect(result.current).toStrictEqual([]);
  });
});
