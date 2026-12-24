// Domicile's own file dialogs, asked for through the portal the compositor
// answers. They come up over the app, as its save dialog.

import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { z } from "zod";

export type FileChooser = {
  /** Pictures and PDFs to add, or `undefined` if the user cancels. */
  open: () => Promise<readonly string[] | undefined>;
  /** A color profile, or `undefined` if the user cancels. */
  openProfile: () => Promise<string | undefined>;
  /** A color card's data file, or `undefined` if the user cancels. */
  openCardData: () => Promise<string | undefined>;
  /** Where to save one file, or `undefined` if the user cancels. */
  saveOne: (wanted: {
    folder?: string | undefined;
    name: string;
  }) => Promise<string | undefined>;
  /** Where to save several files: the path of each, in one folder. */
  saveAll: (wanted: {
    folder?: string | undefined;
    names: readonly string[];
  }) => Promise<readonly string[] | undefined>;
};

export const portalFileChooser = (dbus: Pick<Dbus, "call">): FileChooser => {
  const ask = async (
    member: "OpenFile" | "SaveFile" | "SaveFiles",
    title: string,
    folder: string | undefined,
    options: Record<string, Variant>,
  ) => {
    const answered = await dbus.call({
      body: [
        `/org/freedesktop/portal/desktop/request/domicile_scanner/${crypto.randomUUID().replaceAll("-", "_")}`,
        "domicile-scanner",
        "",
        title,
        {
          ...(folder === undefined
            ? {}
            : { current_folder: variant("ay", bytes(folder)) }),
          ...options,
        },
      ],
      bus: Bus.Session,
      destination: "org.freedesktop.impl.portal.desktop.domicile",
      interface: "org.freedesktop.impl.portal.FileChooser",
      member,
      path: "/org/freedesktop/portal/desktop",
      signature: "osssa{sv}",
    });
    return answered.match({
      Err: (error) => {
        throw new Error("The file dialog did not open", { cause: error });
      },
      Ok: ({ body }) => chosen(body),
    });
  };
  return {
    open: () =>
      ask("OpenFile", "Add files", undefined, {
        filters: variant("a(sa(us))", [
          ["Pictures and PDFs", READABLE.map((type) => [MIME_TYPE, type])],
        ]),
        multiple: variant("b", true),
      }),
    openCardData: async () => {
      const paths = await ask(
        "OpenFile",
        "Choose the card's data file",
        undefined,
        {
          filters: variant("a(sa(us))", [
            [
              "Card data",
              ["*.txt", "*.it8", "*.q60", "*.cie", "*.cgats"].map((name) => [
                GLOB,
                name,
              ]),
            ],
            ["All files", [[GLOB, "*"]]],
          ]),
        },
      );
      return paths?.[0];
    },
    openProfile: async () => {
      const paths = await ask("OpenFile", "Choose a color profile", undefined, {
        filters: variant("a(sa(us))", [
          ["Color profiles", ["*.icc", "*.icm"].map((name) => [GLOB, name])],
        ]),
      });
      return paths?.[0];
    },
    saveAll: async ({ folder, names }) => {
      const paths = await ask(
        "SaveFiles",
        `Save ${String(names.length)} files`,
        folder,
        { files: variant("aay", names.map(bytes)) },
      );
      // The portal renames a file whose name is taken. Only its folder is
      // used, as what happens to such a file is the user's setting.
      const [first] = paths ?? [];
      return first === undefined
        ? undefined
        : names.map((name) => first.replace(/[^/]*$/u, () => name));
    },
    saveOne: async ({ folder, name }) => {
      const paths = await ask("SaveFile", "Save", folder, {
        current_name: variant("s", name),
      });
      return paths?.[0];
    },
  };
};

/** What the scanner service reads. */
const READABLE = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
];

/** What a filter goes by, in the portal's numbers. */
const GLOB = 0;
const MIME_TYPE = 1;

type Variant = { signature: string; value: unknown };

const variant = (signature: string, value: unknown): Variant => ({
  signature,
  value,
});

/** `text` as the portal takes a path: its bytes, ended by a zero. */
const bytes = (text: string): number[] => [
  ...new TextEncoder().encode(text),
  0,
];

/** The paths in the portal's answer, or `undefined` if the user canceled. */
const chosen = (body: readonly unknown[]): readonly string[] | undefined => {
  const [response, results] = answerSchema.parse(body);
  switch (response) {
    case 0: {
      return results.uris?.value.map((uri) =>
        decodeURIComponent(new URL(uri).pathname),
      );
    }
    case 1: {
      return undefined;
    }
    default: {
      throw new Error("The desktop refused the file dialog");
    }
  }
};

/** `ua{sv}`: how it ended, and what was chosen. */
const answerSchema = z.tuple([
  z.number(),
  z.object({ uris: z.object({ value: z.array(z.string()) }).optional() }),
]);
