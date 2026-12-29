// Checks every listed shell against npm, and fails if one has nothing to show.

import shells from "../shells.json";
import { readGallery } from "../src/gallery";
import { parseListings } from "../src/listing";
import { npm } from "../src/registry";
import { report } from "../src/report";

const { lines, passes } = report(
  await readGallery(parseListings(shells), npm(), {}),
);
for (const line of lines) {
  // biome-ignore lint/suspicious/noConsole: the command's output
  console.log(line);
}
if (!passes) {
  throw new Error("a shell has no version to show");
}
