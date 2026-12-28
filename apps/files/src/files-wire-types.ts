// Generated from `platform/system/files/wire/files.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/system/files/src/wire.rs`, write its schema afresh (see
// `tests/files_schema.rs` there) and run `bun run generate` in
// `platform/sdk/core`.
//
// What the Files app asks `domicile-files`, as the service reads it. Types
// only: the service checks each request.

/** What to do with an item whose name is taken where it goes. */
export type Clash =
  | {
      type: "refuse";
    }
  | {
      type: "keep_both";
    }
  | {
      at: string;
      type: "replace";
    };

/**
 * A request from the app. Each is answered when it is done, so a slow one
 * holds up no other. Paths are absolute.
 */
export type FilesRequest =
  | {
      folder: string;
      type: "list";
    }
  | {
      name: string;
      path: string;
      type: "rename";
    }
  | {
      clash: Clash;
      into: string;
      paths: readonly string[];
      type: "move";
    }
  | {
      clash: Clash;
      into: string;
      paths: readonly string[];
      type: "copy";
    }
  | {
      name: string;
      paths: readonly string[];
      type: "compress";
    }
  | {
      path: string;
      type: "extract";
    }
  | {
      contents: string;
      into: string;
      more: boolean;
      name: string;
      type: "save";
    }
  | {
      contents: string;
      path: string;
      type: "append";
    }
  | {
      name: string;
      path: string;
      type: "keep";
    }
  | {
      folder: string;
      query: Query;
      type: "search";
    }
  | {
      request: number;
      type: "cancel";
    }
  | {
      at: string;
      paths: readonly string[];
      type: "trash";
    }
  | {
      type: "list_trash";
    }
  | {
      path: string;
      type: "openers";
    }
  | {
      path: string;
      type: "space";
    }
  | {
      path: string;
      type: "thumbnail";
    }
  | {
      changed: number;
      path: string;
      picture: string;
      type: "keep_thumbnail";
    }
  | {
      paths: readonly string[];
      type: "put_back";
    }
  | {
      paths: readonly string[];
      type: "delete";
    };

/** What a search looks for. Hidden items and what links lead to are left out. */
export type Query = {
  /** Only what changed since, in milliseconds since 1970. */
  changed_since_ms?: number | null | undefined;
  /** Only files with one of these endings, such as `jpg`, unless empty. */
  endings: readonly string[];
  /** Only files of more bytes. */
  larger_than?: number | null | undefined;
  /**
   * Words that must each be in the name, or in the words of a text file,
   * Office document or PDF.
   */
  text: string;
};
