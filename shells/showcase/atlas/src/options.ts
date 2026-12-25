import { defineOptions, onPage, option } from "@domicile-desktop/sdk/options";
import { START_PAGE } from "@domicile-desktop/showcase-kit/start-page";

/** What the desk's config and the Settings app set. */
export const options = defineOptions({
  clock: onPage("appearance", {
    twentyFourHours: option.toggle("24-hour clock", false),
  }),
  startPage: option.text("Page a new web window opens", START_PAGE),
});
