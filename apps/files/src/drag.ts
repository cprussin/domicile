// Files dragged in the app, from one of its windows to another, and out to other
// apps.

import { z } from "zod";

/**
 * Holds a {@link Carried} as JSON. The engine gives other apps the files it
 * names, and never this itself: see
 * docs/architecture/APP-MODULES.md#dragging-files.
 */
const TYPE = "application/x-domicile-files";

export const carriedSchema = z.object({
  /** Whether they move where they go, or are copied. */
  cut: z.boolean(),
  paths: z.array(z.string()),
});

export type Carried = z.output<typeof carriedSchema>;

type Data = Pick<DataTransfer, "getData" | "setData" | "types">;

/** Puts `carried` in `data`, and its paths as text. */
export const carry = (data: Data, carried: Carried) => {
  data.setData(TYPE, JSON.stringify(carried));
  data.setData("text/plain", carried.paths.join("\n"));
};

/** Whether `data` holds files, which can be told before they are dropped. */
export const carries = (data: Pick<Data, "types">): boolean =>
  data.types.includes(TYPE);

export const carriedIn = (data: Data): Carried | undefined =>
  carries(data)
    ? carriedSchema.parse(JSON.parse(data.getData(TYPE)))
    : undefined;
