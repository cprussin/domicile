import { describe, expect, it, mock } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import { pagesOf } from "./documents";
import { SCANNED } from "./fake-arrange";
import { fakeService } from "./fake-scanner";
import { useArrange } from "./useArrange";
import { usePageActions } from "./usePageActions";

describe(usePageActions, () => {
  it("keeps a turn made while the page is cut", async () => {
    const developing = Promise.withResolvers<void>();
    const maker = fakeService();
    const { develop } = maker;
    const { result } = renderHook(() => {
      const arrange = useArrange([
        { id: "document", pages: [{ ...SCANNED, id: "page" }] },
      ]);
      const actions = usePageActions({
        arrange,
        chooser: { open: () => Promise.resolve(undefined) },
        deep: false,
        fail: mock(),
        maker: {
          ...maker,
          develop: async (...asked) => {
            await developing.promise;
            return develop(...asked);
          },
        },
        on: new Set(["page"]),
      });
      return { actions, pages: pagesOf(arrange.documents) };
    });
    act(() => {
      result.current.actions.halve();
    });
    act(() => {
      result.current.actions.turn(1);
    });
    developing.resolve();
    await waitFor(() => {
      expect(result.current.pages).toHaveLength(2);
    });
    expect(result.current.pages.map(({ turned }) => turned)).toEqual([1, 1]);
  });
});
