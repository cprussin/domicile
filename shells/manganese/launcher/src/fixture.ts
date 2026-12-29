// A desk with no icons installed, whose editor opens every file.

import { Ok } from "@cprussin/option-result";
import type { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { FileType } from "@domicile-desktop/sdk/system";

/** Answers what opening a file asks of `fake`. */
export const answerOpening = (fake: FakeDesktop): void => {
  fake.answer("apps.openers", (path) =>
    Ok({
      contentType: "text/plain",
      known: true,
      openers: [
        {
          app: {
            command: ["editor"],
            comment: undefined,
            genericName: undefined,
            icon: undefined,
            id: "editor.desktop",
            keywords: [],
            mimeTypes: ["text/plain"],
            name: "Editor",
            noDisplay: false,
            preview: undefined,
            terminal: false,
            windowClass: undefined,
          },
          command: ["editor", path],
        },
      ],
    }),
  );
  fake.answer("files.stat", () =>
    Ok({
      fileType: FileType.File,
      modifiedMs: undefined,
      realPath: undefined,
      size: 0,
    }),
  );
  // Each named by its id, as the compositor names one with no entry.
  fake.answer("apps.names", (ids) =>
    Ok(ids.map((id) => ({ icon: id, id, name: id }))),
  );
  fake.answer("apps.icons", () => Ok([]));
};
