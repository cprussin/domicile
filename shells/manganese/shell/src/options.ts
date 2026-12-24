import { defineOptions, onPage, option } from "@domicile-desktop/sdk/options";

/** Every half hour of the day, as `HH:MM`, for the night light's hours. */
const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) =>
    `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 === 0 ? "00" : "30"}`,
);

/**
 * manganese's options, set under `shell_options` in the config or on the
 * Settings app's pages. See `docs/WRITING-A-SHELL.md#options`.
 */
export const options = defineOptions({
  assistant: onPage("assistant", {
    // Hands-free is then a call, which takes an OpenAI API key.
    liveVoice: option.toggle(
      "Live voice when hands-free (sends your voice to OpenAI)",
      false,
    ),
    // `recommended` is the ChatGPT plan's, or the first API key's.
    model: option.choice(
      "Model",
      ["recommended", "openai", "claude", "gemini", "openrouter"],
      "recommended",
    ),
    // One model by its id, over the choice above.
    modelId: option.text("Exact model (optional)", ""),
    programs: option.toggle("Run programs and change files", true),
    // The user can say no each time, too.
    shareWindow: option.toggle("Share the window I'm in", true),
    speak: option.toggle("Speak answers when I talk", true),
  }),
  brightness: onPage("displays", {
    automatic: option.toggle("Adjust brightness automatically", true),
  }),
  clock: onPage("appearance", {
    format: option.choice("Clock format", ["24h", "12h"], "24h"),
    seconds: option.toggle("Show seconds", true),
  }),
  effects: onPage("appearance", {
    // Shader effects: workspace switches blur, the overview blurs the
    // wallpaper, and the theme wipe has a soft edge.
    // Off under reduced motion whatever this says.
    windows: option.toggle("Window effects", true),
  }),
  // A face installed on the computer, by name. Inter ships with manganese.
  font: onPage("appearance", option.text("Desktop font", "Inter")),
  keymap: onPage("keyboard", {
    hideDefault: option.toggle("Hide the keymap on the first one", false),
  }),
  // biome-ignore assist/source/useSortedKeys: Settings shows them in this order
  nightLight: onPage("displays", {
    // Sunset in the time zone's principal city.
    schedule: option.choice(
      "Schedule",
      ["sunset to sunrise", "custom", "off"],
      "sunset to sunrise",
    ),
    // A custom schedule's hours, and sunset to sunrise's where the sun
    // neither rises nor sets.
    from: option.choice("Custom start", HALF_HOURS, "22:00"),
    to: option.choice("Custom end", HALF_HOURS, "07:00"),
    warmth: option.number("Warmth (0 to 100)", 50, { max: 100, min: 0 }),
  }),
  // An argv for dictation to run in place of domicile-speech. Empty runs
  // domicile-speech. See docs/SPEECH.md.
  speech: onPage("apps", option.list("Speech-to-text program", [])),
  // Overrides of the design tokens, over `runManganese`'s `theme`. See
  // "Theming" in docs/guidelines/STYLING.md.
  theme: onPage("appearance", option.theme("Theme colors and sizes")),
  wallpaper: onPage("appearance", {
    rotate: option.toggle("Change the wallpaper every minute", true),
  }),
  windows: onPage("appearance", {
    // In a hidden tab's card, under its title.
    tabPictures: option.toggle("Show a picture of a hidden tab", true),
  }),
});
