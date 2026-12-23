// Files dragged or copied in the app, also from one of its windows to another.

import { z } from "zod";

/** Holds a {@link Carried} as JSON. Other apps can't read it. */
const TYPE = "application/x-domicile-files";

export const carriedSchema = z.object({
  /** Whether they move where they go, or are copied. */
  cut: z.boolean(),
  paths: z.array(z.string()),
});

export type Carried = z.output<typeof carriedSchema>;

type Data = Pick<DataTransfer, "getData" | "setData" | "types">;

/** Puts `carried` in `data`, and for other apps its paths as text. */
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
