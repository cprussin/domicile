import type { Showcase } from "./desktops";

/**
 * What the website adds to a showcase desktop's styles, for a web page's sake.
 * Nightjar keeps every session's pages laid out beneath the one shown, tinted;
 * in a browser with no GPU, drawing them all starves the page of frames. On
 * Domicile the hidden ones must stay laid out, so only the website skips them.
 */
export const SITE_STYLES: Partial<Record<Showcase, string>> = {
  nightjar: `.pane[data-seen="false"] .inside { content-visibility: hidden; }`,
};

/** Adds `showcase`'s website styles to the page, if it has any. */
export const addSiteStyles = (showcase: Showcase): void => {
  const styles = SITE_STYLES[showcase];
  if (styles !== undefined) {
    const element = document.createElement("style");
    element.textContent = styles;
    document.head.append(element);
  }
};
