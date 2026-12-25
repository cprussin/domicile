// The languages Electron's own text comes in, and which of them it uses for a
// system locale: what `app.getLocale()` answers.

/** The locales Electron ships on Linux. */
const UI_LOCALES: ReadonlySet<string> = new Set([
  ...["af", "am", "ar", "bg", "bn", "ca", "cs", "da", "de", "el", "en-GB"],
  ...["en-US", "es", "es-419", "et", "fa", "fi", "fil", "fr", "gu", "he"],
  ...["hi", "hr", "hu", "id", "it", "ja", "kn", "ko", "lt", "lv", "ml", "mr"],
  ...["ms", "nb", "nl", "pl", "pt-BR", "pt-PT", "ro", "ru", "sk", "sl", "sr"],
  ...["sv", "sw", "ta", "te", "th", "tr", "uk", "ur", "vi", "zh-CN", "zh-TW"],
]);

/** The locale a language on its own, or an older name for one, stands for. */
const ALIASES = new Map([
  ["en", "en-US"],
  ["iw", "he"],
  ["no", "nb"],
  ["pt", "pt-BR"],
  ["tl", "fil"],
  ["zh", "zh-CN"],
]);

/**
 * The locale Electron uses for `locale`, a language tag such as `de-DE`: `de`.
 * American English for a language it has no text in. From Chromium's
 * `l10n_util::CheckAndResolveLocale`.
 */
export const uiLocale = (locale: string): string => {
  const [language = "", region] = locale.split("-");
  const candidates = [
    locale,
    region === undefined ? language : regional(language, region),
    ALIASES.get(language) ?? language,
  ];
  return candidates.find((candidate) => UI_LOCALES.has(candidate)) ?? "en-US";
};

/** The locale for `language` in a `region` that has none of its own. */
const regional = (language: string, region: string) => {
  switch (language) {
    case "en": {
      return region === "LR" || region === "PH" ? "en-US" : "en-GB";
    }
    case "es": {
      return region === "ES" ? "es" : "es-419";
    }
    case "pt": {
      return "pt-PT";
    }
    case "zh": {
      return region === "HK" || region === "MO" ? "zh-TW" : "zh-CN";
    }
    default: {
      return language;
    }
  }
};
