import type {
  WebViewIdentityField,
  WebViewIdentityProvider,
  WebViewIdentityPurpose,
} from "@domicile-desktop/sdk/webview-element";

/** Who signs in where, as a site's "Sign in with" step says it. */
export type IdentitySite = {
  providers: readonly Pick<WebViewIdentityProvider, "name">[];
  purpose: WebViewIdentityPurpose;
  site: string;
};

/** "Sign in to medium.com with google.com", by what the site signs in for. */
export const identityTitle = ({
  providers,
  purpose,
  site,
}: IdentitySite): string => {
  const verb = PURPOSE_VERBS[purpose];
  const [provider, ...more] = providers;
  return provider !== undefined && more.length === 0
    ? `${verb} ${site} with ${provider.name}`
    : `${verb} ${site}`;
};

/** What the button that signs in with the account of `name` says. */
export const continueAs = (name: string): string =>
  `Continue as ${name.split(/\s+/u)[0] ?? name}`;

/** What signing in for the first time shares. */
export const identitySharing = (
  provider: string,
  shared: readonly WebViewIdentityField[],
): string =>
  `To continue, ${provider} will share your ${LIST.format(
    shared.map((field) => FIELD_NAMES[field]),
  )} with this site.`;

/** Says the user has to sign in to `provider` first. */
export const signedOutOf = (provider: string): string =>
  `You're not signed in to ${provider}. Sign in there, then come back to pick your account.`;

/** Says `provider` refused to sign the user in to `site`. */
export const identityRefusal = (
  provider: string,
  site: string,
): { message: string; title: string } => ({
  message: `${provider} didn't let ${site} sign you in. Try again later, or use the site's own sign-in.`,
  title: `Can't sign in with ${provider}`,
});

const PURPOSE_VERBS: Record<WebViewIdentityPurpose, string> = {
  continue: "Continue to",
  "sign-in": "Sign in to",
  "sign-up": "Sign up to",
  use: "Use",
};

const FIELD_NAMES: Record<WebViewIdentityField, string> = {
  email: "email address",
  name: "name",
  "phone-number": "phone number",
  picture: "profile picture",
  username: "username",
};

const LIST = new Intl.ListFormat("en-US", { type: "conjunction" });
