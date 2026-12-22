import type { WebViewLoginRequest } from "@domicile-desktop/sdk/webview-element";

import type { FoundLogin } from "./find-login";

/** What the panel's button says, and the page's button it presses. */
export const FILL_IN = "Fill in";

/** The form that asks for app `name`'s `login`, drawn with `style`. */
export const loginRequest = (
  { password, url, username }: FoundLogin,
  name: string,
  style: string,
): WebViewLoginRequest => ({
  ...(password && { password: "Password" }),
  ...(username && { username: "Username" }),
  style,
  submit: FILL_IN,
  title: name,
  url,
});
