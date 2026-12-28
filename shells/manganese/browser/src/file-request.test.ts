import { describe, expect, it } from "bun:test";
import { WEBVIEW_FILE_CHOOSER_EVENT } from "@domicile-desktop/sdk/webview-element";
import { ChooserMode } from "@domicile-desktop/sdk-component-library/file-request";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { fileRequestOf } from "./file-request";

/**
 * A fake engine file chooser event, recording its answers in order. Built by
 * hand because the test DOM lacks the engine's event type.
 */
const asking = (mode: string, answers: string[] = []) =>
  Object.assign(new Event(WEBVIEW_FILE_CHOOSER_EVENT), {
    accept: ["png", "jpg"],
    cancel: () => {
      answers.push("cancel");
    },
    choose: (paths: readonly string[]) => {
      answers.push(`choose ${paths.join(",")}`);
    },
    currentFolder: "/home/someone/Scratch" as string | undefined,
    home: "/home/someone",
    mode,
    origin: "https://photos.example.com" as string | undefined,
    suggestedName: "photo.png",
    types: (() => []) as (() => readonly DomicileFileType[]) | undefined,
  });

/** Folders the request should hand to the picker as they are. */
const listed: Folders = {
  create: () => {
    throw new Error("unexpected create");
  },
  list: (path) => Promise.resolve([`${path}/a`, `${path}/b/`]),
  userFolders: () => Promise.resolve([]),
  watch: () => () => undefined,
};

describe("fileRequestOf", () => {
  it("reads each of the engine's modes", () => {
    expect(
      ["open", "open-multiple", "open-folder", "upload-folder", "save"].map(
        (mode) => fileRequestOf(asking(mode), listed).mode,
      ),
    ).toStrictEqual([
      ChooserMode.Open,
      ChooserMode.OpenMultiple,
      ChooserMode.OpenFolder,
      ChooserMode.UploadFolder,
      ChooserMode.Save,
    ]);
  });

  // A newer engine may send a mode this shell does not know.
  it("refuses a mode it cannot name", () => {
    expect(() => fileRequestOf(asking("open-everything"), listed)).toThrow();
  });

  it("offers the kinds of file the page names", () => {
    const types = [
      { extensions: ["png", "jpg"], name: "Pictures" },
      { extensions: [], name: "All files" },
    ];
    const event = Object.assign(asking("open"), { types: () => types });

    expect(fileRequestOf(event, listed).filters).toStrictEqual(types);
  });

  // `undefined` is an engine without them.
  it.each([() => [], undefined])("offers no choice for no kinds", (types) => {
    const event = Object.assign(asking("open"), { types });

    expect(fileRequestOf(event, listed).filters).toBeUndefined();
  });

  it("keeps what the page will take, the name it suggests and the home", () => {
    const request = fileRequestOf(asking("save"), listed);

    expect(request.accept).toStrictEqual(["png", "jpg"]);
    expect(request.suggestedName).toBe("photo.png");
    expect(request.home).toBe("/home/someone");
  });

  it("names the site that asked", () => {
    expect(fileRequestOf(asking("upload-folder"), listed).site).toBe(
      "photos.example.com",
    );
  });

  // An engine without the attribute sends none; a page with no site, "", or
  // "file://" for a file of the user's own.
  it("names no site for a page with none", () => {
    expect(
      [undefined, "", "file://"].map(
        (origin) =>
          fileRequestOf(
            Object.assign(asking("upload-folder"), { origin }),
            listed,
          ).site,
      ),
    ).toStrictEqual([undefined, undefined, undefined]);
  });

  // A download starts in the download folder.
  it("starts in the folder the engine names", () => {
    expect(fileRequestOf(asking("save"), listed).currentFolder).toBe(
      "/home/someone/Scratch",
    );
  });

  // An engine without the attribute sends none; one with no folder, "".
  it("starts in the home when the engine names no folder", () => {
    expect(
      [undefined, ""].map(
        (folder) =>
          fileRequestOf(
            Object.assign(asking("save"), { currentFolder: folder }),
            listed,
          ).currentFolder,
      ),
    ).toStrictEqual([undefined, undefined]);
  });

  it("answers the engine through the event", () => {
    const answers: string[] = [];

    fileRequestOf(asking("open-multiple", answers), listed).choose([
      "a.png",
      "b.jpg",
    ]);
    fileRequestOf(asking("open", answers), listed).cancel();

    expect(answers).toStrictEqual(["choose a.png,b.jpg", "cancel"]);
  });

  it("browses the folders it is given", () => {
    expect(fileRequestOf(asking("open"), listed).folders).toBe(listed);
  });
});
