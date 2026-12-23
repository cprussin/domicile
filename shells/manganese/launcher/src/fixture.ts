// A desk with no applications or icons installed, whose `domicile open` opens
// every file with `xdg-open`.

import { Ok } from "@cprussin/option-result";
import type { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { FileType } from "@domicile-desktop/sdk/system";

/** What `domicile open --which` prints. */
const OPENER = "xdg-open.desktop\n";

/** Answers what opening a file asks of `fake`. */
export const answerOpening = (fake: FakeDesktop): void => {
  fake.answer("processes.run", (argv) =>
    argv.slice(0, 3).join(" ") === "domicile open --which"
      ? Ok({ code: 0, signal: undefined, stderr: "", stdout: OPENER })
      : new Promise<never>(() => undefined),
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
