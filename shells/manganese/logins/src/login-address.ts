/** The most a host name's label holds. */
const LABEL_LENGTH = 63;

/**
 * The address a password manager keeps app `appId`'s logins under, one no site
 * can have. `undefined` for an id that names no app.
 */
export const loginAddress = (appId: string): string | undefined => {
  const label = appId
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, LABEL_LENGTH)
    .replace(/-$/, "");
  return label === "" ? undefined : `https://${label}.domicile-app/`;
};
