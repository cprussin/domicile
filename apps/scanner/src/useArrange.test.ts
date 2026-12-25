import { describe, expect, it } from "bun:test";
import { act, renderHook } from "@testing-library/react";

import { pagesOf, withoutPages, withSplit, withTurned } from "./documents";
import { useArrange } from "./useArrange";

const scanned = (name: string) => ({
  dpi: 300,
  height: 10,
  path: `/pages/${name}.png`,
  turned: 0 as const,
  width: 10,
});

/** The hook holding pages a, b and c in one document. */
const arranged = () => {
  const { result } = renderHook(() => useArrange());
  act(() => {
    for (const name of ["a", "b", "c"]) {
      result.current.addPage(scanned(name));
    }
  });
  const id = (at: number) => pagesOf(result.current.documents)[at]?.id ?? "";
  const only = () => result.current.documents[0]?.id ?? "";
  return { id, only, result };
};

describe("useArrange", () => {
  it("puts scanned pages in one document", () => {
    const { result } = arranged();
    expect(result.current.documents).toHaveLength(1);
    expect(pagesOf(result.current.documents).map(({ path }) => path)).toEqual([
      "/pages/a.png",
      "/pages/b.png",
      "/pages/c.png",
    ]);
  });

  it("undoes and redoes changes", () => {
    const { id, result } = arranged();
    expect(result.current.redo).toBeUndefined();
    act(() => {
      result.current.change((all, newId) => withSplit(all, id(1), newId));
    });
    expect(result.current.documents).toHaveLength(2);
    act(() => {
      result.current.undo?.();
    });
    expect(result.current.documents).toHaveLength(1);
    act(() => {
      result.current.redo?.();
    });
    expect(result.current.documents).toHaveLength(2);
  });

  it("picks one page, a run of them, and more one by one", () => {
    const { id, result } = arranged();
    act(() => {
      result.current.pick([id(2)]);
    });
    act(() => {
      result.current.pickTo(id(1));
    });
    expect([...result.current.picked]).toEqual([id(1), id(2)]);
    act(() => {
      result.current.pickTo(id(0));
    });
    expect(result.current.picked.size).toBe(3);
    act(() => {
      result.current.togglePicked(id(1));
    });
    expect([...result.current.picked]).toEqual([id(0), id(2)]);
    act(() => {
      result.current.togglePicked(id(1));
    });
    expect(result.current.picked.size).toBe(3);
  });

  it("no longer picks a page that is gone", () => {
    const { id, result } = arranged();
    act(() => {
      result.current.pick([id(0), id(1)]);
    });
    act(() => {
      result.current.change((all) => withoutPages(all, new Set([id(0)])));
    });
    expect([...result.current.picked]).toEqual([id(0)]);
  });

  it("knows a document is saved until it changes", () => {
    const { id, only, result } = arranged();
    expect(result.current.isSaved(only())).toBeFalse();
    act(() => {
      result.current.markSaved(result.current.documents);
    });
    expect(result.current.isSaved(only())).toBeTrue();
    act(() => {
      result.current.change((all) => withTurned(all, new Set([id(0)]), 1));
    });
    expect(result.current.isSaved(only())).toBeFalse();
    act(() => {
      result.current.undo?.();
    });
    expect(result.current.isSaved(only())).toBeTrue();
  });

  it("counts pages saved one by one as saved", () => {
    const { only, result } = arranged();
    const pages = pagesOf(result.current.documents);
    act(() => {
      result.current.markSaved(
        pages.slice(1).map((page) => ({ pages: [page] })),
      );
    });
    expect(result.current.isSaved(only())).toBeFalse();
    act(() => {
      result.current.markSaved([{ pages: pages.slice(0, 1) }]);
    });
    expect(result.current.isSaved(only())).toBeTrue();
  });

  it("leaves pages held unsaved, though not among the documents", () => {
    const { only, result } = arranged();
    act(() => {
      result.current.markSaved(result.current.documents);
    });
    expect(result.current.unsaved).toEqual([]);
    act(() => {
      result.current.hold([scanned("d")]);
    });
    expect(result.current.unsaved).toMatchObject([
      {
        id: only(),
        pages: ["a", "b", "c", "d"].map((name) => scanned(name)),
      },
    ]);
    expect(pagesOf(result.current.documents)).toHaveLength(3);
  });

  it("gives every file it held when cleared, removed pages' too", () => {
    const { id, result } = arranged();
    act(() => {
      result.current.change((all) => withoutPages(all, new Set([id(0)])));
    });
    let files: string[] = [];
    act(() => {
      files = result.current.clear();
    });
    expect(files).toEqual(["/pages/a.png", "/pages/b.png", "/pages/c.png"]);
    expect(result.current.documents).toEqual([]);
    expect(result.current.undo).toBeUndefined();
  });
});
