import { describe, expect, it, mock } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import type { PlannedFile } from "./file-names";
import type { PageMaker } from "./scanner-service";
import { Saved } from "./scanner-service";
import type { SaveSettings } from "./settings";
import { DOCUMENT } from "./settings";
import { useSaving } from "./useSaving";

const file = (name: string): PlannedFile => ({
  name,
  pages: [
    {
      dpi: 300,
      height: 10,
      id: name,
      path: "/pages/a.png",
      turned: 1,
      width: 10,
    },
  ],
});

const render = (
  over: {
    save?: Partial<SaveSettings>;
    made?: PageMaker["save"];
    one?: string | undefined;
    runAfter?: () => Promise<void>;
  } = {},
) => {
  const save = mock<PageMaker["save"]>(
    over.made ??
      (async (files) =>
        Saved.Saved(files.map(({ path }) => ({ bytes: 1, path })))),
  );
  const given = {
    chooser: {
      saveAll: mock(async ({ names }: { names: readonly string[] }) =>
        names.map((name) => `/home/me/${name}`),
      ),
      saveOne: mock(async () => ("one" in over ? over.one : "/home/me/x.pdf")),
    },
    fail: mock(),
    folder: "/home/me/Scans",
    maker: { save },
    onFolder: mock(),
    onSaved: mock(),
    runAfter: mock(over.runAfter ?? (async () => undefined)),
    save: { ...DOCUMENT.save, ...over.save },
  };
  const { result } = renderHook(() => useSaving(given));
  return { ...given, result };
};

describe("useSaving", () => {
  it("saves one file where the user says", async () => {
    const all = render();
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await waitFor(() => {
      expect(all.onSaved).toHaveBeenCalled();
    });
    expect(all.chooser.saveOne).toHaveBeenCalledWith({
      folder: "/home/me/Scans",
      name: "Scan.pdf",
    });
    expect(all.maker.save.mock.calls[0]?.[0]).toEqual([
      {
        pages: [{ dpi: 300, path: "/pages/a.png", turns: "right" }],
        path: "/home/me/x.pdf",
      },
    ]);
    expect(all.maker.save.mock.calls[0]?.[2]).toBe("replace");
    expect(all.onFolder).toHaveBeenCalledWith("/home/me");
    expect(all.runAfter).not.toHaveBeenCalled();
    expect(all.result.current.busy).toBeFalse();
  });

  it("saves with the password set", async () => {
    const all = render({ save: { password: "hush" } });
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await waitFor(() => {
      expect(all.onSaved).toHaveBeenCalled();
    });
    expect(all.maker.save.mock.calls[0]?.[1]).toMatchObject({
      password: "hush",
    });
  });

  it("saves nothing once canceled", async () => {
    const all = render({ one: undefined });
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await act(() => Promise.resolve());
    expect(all.maker.save).not.toHaveBeenCalled();
    expect(all.fail).not.toHaveBeenCalled();
  });

  it("asks what to do about names that are taken", async () => {
    const answers = [
      Saved.NameTaken(["/home/me/1.pdf"]),
      Saved.Saved([{ bytes: 1, path: "/home/me/1 2.pdf" }]),
    ];
    const all = render({
      made: async () => answers.shift() ?? Saved.Saved([]),
      save: { clash: "ask" },
    });
    act(() => {
      all.result.current.start([file("1.pdf"), file("2.pdf")]);
    });
    await waitFor(() => {
      expect(all.result.current.taken?.paths).toEqual(["/home/me/1.pdf"]);
    });
    expect(all.maker.save.mock.calls[0]?.[2]).toBe("ask");
    act(() => {
      all.result.current.taken?.keepBoth();
    });
    await waitFor(() => {
      expect(all.onSaved).toHaveBeenCalled();
    });
    expect(all.maker.save.mock.calls[1]?.[2]).toBe("number");
    expect(all.result.current.taken).toBeUndefined();
  });

  it("runs the user's command with the files", async () => {
    const all = render({ save: { runAfter: " upload " } });
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await waitFor(() => {
      expect(all.runAfter).toHaveBeenCalledWith("upload", ["/home/me/x.pdf"]);
    });
  });

  it("says that the files are saved when the command fails", async () => {
    const all = render({
      runAfter: () => Promise.reject(new Error("no")),
      save: { runAfter: "upload" },
    });
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await waitFor(() => {
      expect(all.fail).toHaveBeenCalled();
    });
    expect(all.fail.mock.calls[0]?.[1]).toContain("files are saved");
    expect(all.onSaved).toHaveBeenCalled();
  });

  it("says why it can't save", async () => {
    const all = render({ made: () => Promise.reject(new Error("full")) });
    act(() => {
      all.result.current.start([file("Scan.pdf")]);
    });
    await waitFor(() => {
      expect(all.fail).toHaveBeenCalledWith(new Error("full"), "Can't save");
    });
    expect(all.result.current.busy).toBeFalse();
  });
});
