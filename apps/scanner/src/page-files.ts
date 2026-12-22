import type { Files } from "@domicile-desktop/sdk/desktop/files";

/** Reads the pictures the scanner service makes. */
export type PageFiles = Pick<Files, "read">;
