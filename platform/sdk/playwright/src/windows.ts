import { z } from "zod";
import type { Domicile } from "./domicile.ts";

const windowsSchema = z.array(
  z.object({
    app: z.string().nullish(),
    held_by: z.string().nullish(),
    id: z.string(),
    kind: z.enum(["browser", "native"]),
    title: z.string(),
  }),
);

export type ListedWindow = z.infer<typeof windowsSchema>[number];

/** The desk's native windows, in the order they opened. */
export const nativeWindows = async (
  domicile: Domicile,
  timeout?: number,
): Promise<ListedWindow[]> =>
  windowsSchema
    .parse(JSON.parse(await domicile.run(["list-windows", "--json"], timeout)))
    .filter((window) => window.kind === "native");
