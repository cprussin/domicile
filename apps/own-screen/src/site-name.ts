/**
 * How the user knows the site at `origin`: its name, or all of its address when
 * the connection does not prove the name.
 */
export const siteName = (origin: string): string => {
  if (origin === "") {
    return "a website";
  } else {
    const { host, protocol } = new URL(origin);
    switch (protocol) {
      case "chrome-extension:":
        return "an extension";
      case "domicile:":
        return "an app";
      case "file:":
        return "a page on your computer";
      case "https:":
        return host;
      default:
        return `${protocol}//${host}`;
    }
  }
};

/** Who asks, where only the kind of site fits. */
export const siteKind = (origin: string): string =>
  NAMELESS.test(origin) ? siteName(origin) : "a website";

const NAMELESS = /^(chrome-extension|domicile|file):/;
