// Sending pages on without saving them: to a printer, a mail, the clipboard,
// another app or a fax.

import { useCallback, useState } from "react";

import type { Desk } from "./desk";
import type { Page } from "./documents";
import type { PlannedFile } from "./file-names";
import { makingFor, pageToSave, TURNS } from "./making";
import type { PageFiles } from "./page-files";
import { cutRecipe } from "./recipe";
import type { PageMaker } from "./scanner-service";
import { SavedKind } from "./scanner-service";
import type { SaveSettings } from "./settings";

type Options = {
  desk: Desk;
  fail: (error: unknown, doing: string) => void;
  files: PageFiles;
  maker: Pick<PageMaker, "develop" | "save">;
  save: SaveSettings;
};

/** How a fax is sent: `command` gets the file's path after it. */
export type Fax = { number: string; command: string };

export type Sharing = {
  /** Whether files are being made to send. */
  busy: boolean;
  email: (plan: readonly PlannedFile[]) => void;
  open: (plan: readonly PlannedFile[]) => void;
  fax: (plan: readonly PlannedFile[], fax: Fax) => void;
  copyText: (pages: readonly Page[]) => void;
  copyPicture: (page: Page) => void;
};

export const useSharing = ({
  desk,
  fail,
  files,
  maker,
  save,
}: Options): Sharing => {
  const [busy, setBusy] = useState(false);

  /** The files, made where the service keeps those for other apps. */
  const make = async (
    plan: readonly PlannedFile[],
    how: SaveSettings,
  ): Promise<string[]> => {
    const saved = await maker.save(
      plan.map(({ name, pages }) => ({
        pages: pages.map(pageToSave),
        path: name,
      })),
      makingFor(how),
      // An app may still need the last file of this name.
      "number",
    );
    switch (saved.kind) {
      case SavedKind.NameTaken: {
        throw new Error("a file with a number was refused");
      }
      case SavedKind.Saved: {
        return saved.files.map(({ path }) => path);
      }
    }
  };

  const read = async (path: string): Promise<Uint8Array> =>
    (await files.read(path)).match({
      Err: (error) => {
        throw new Error(`cannot read ${path}`, { cause: error });
      },
      Ok: (bytes) => bytes,
    });

  /** Does `work`, and says `doing` failed if it does. */
  const during = useCallback(
    (doing: string, work: () => Promise<void>) => {
      setBusy(true);
      work()
        .catch((error: unknown) => {
          fail(error, doing);
        })
        .finally(() => {
          setBusy(false);
        });
    },
    [fail],
  );

  return {
    busy,
    copyPicture: (page) => {
      during("Can't copy the picture", async () => {
        const made = await maker.develop(
          page.path,
          cutRecipe(page.dpi, false, { turns: TURNS[page.turned] }),
        );
        await desk.copyPicture(await read(made.page.path));
      });
    },
    copyText: (pages) => {
      during("Can't copy the text", async () => {
        const [path = ""] = await make([{ name: "Copied text.txt", pages }], {
          ...save,
          format: "text",
          readText: true,
        });
        await desk.copyText(new TextDecoder().decode(await read(path)));
      });
    },
    email: (plan) => {
      during("Can't start the email", async () => {
        const [first] = plan;
        const paths = await make(plan, save);
        await desk.email(withoutExtension(first?.name ?? ""), paths);
      });
    },
    fax: (plan, { command, number }) => {
      during("The fax wasn't sent", async () => {
        // What every fax program reads, whatever the pages are saved as.
        const paths = await make(
          plan.map(({ name, pages }) => ({
            name: `${withoutExtension(name)}.ps`,
            pages,
          })),
          { ...save, format: "postscript", readText: false },
        );
        await desk.run(command.replaceAll("{number}", quoted(number)), paths);
      });
    },
    open: (plan) => {
      during("Can't open it in another app", async () => {
        for (const path of await make(plan, save)) {
          await desk.open(path);
        }
      });
    },
  };
};

const withoutExtension = (name: string): string =>
  name.replace(/\.[^.]*$/u, "");

/** `text` as one word of a shell command. */
const quoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;
