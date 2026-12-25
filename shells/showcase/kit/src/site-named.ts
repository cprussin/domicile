/** The site at `origin` as a question names it. */
export const siteNamed = (origin: string): string => {
  const host = URL.parse(origin)?.host ?? "";
  return host === "" ? "This page" : host;
};
