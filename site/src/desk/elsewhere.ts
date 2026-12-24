/** Another site a desk window was sent to, if it's a web page at all. */
export const elsewhere = (url: string | undefined): URL | undefined => {
  const parsed = url === undefined ? null : URL.parse(url);
  return parsed !== null &&
    (parsed.protocol === "https:" || parsed.protocol === "http:")
    ? parsed
    : undefined;
};
