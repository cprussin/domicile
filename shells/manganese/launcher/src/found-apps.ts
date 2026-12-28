// The applications and bookmarks the launcher offers, with their pictures.

/** An application a desktop entry offers. */
export type DesktopEntry = {
  /** The desktop file ID: its path under `applications/`, `/` read as `-`. */
  id: string;
  name: string;
  /** What the entry says it is for, or empty for an entry that says nothing. */
  comment: string;
  /** The argv it runs, to show. A web app has none. */
  command: readonly string[];
  /** The icon it names, as a `data:` URL, or `undefined` for none found. */
  icon: string | undefined;
  /** The picture it names for a launcher's preview, likewise. */
  preview: string | undefined;
  /** The web app it is, or `undefined` for an installed application. */
  webApp?: WebApp | undefined;
};

/**
 * A site the launcher offers as an application: it opens or brings up the
 * site's one app window, app `appId`'s, as `domicile open --app --id` does.
 * Drawn with its site's icon.
 */
export type WebApp = {
  appId: string;
  name: string;
  url: string;
  /**
   * The id of the browser profile its window opens in, such as `work`. By
   * default, the one its site opens in.
   */
  profile?: string | undefined;
};

/** A URL the desk offers by name. */
export type Bookmark = {
  name: string;
  url: string;
  /** The browser profile it opens in, or `undefined` for its site's. */
  profile?: string | undefined;
  /** The icon its site names, as a `data:` URL, or `undefined` for none found. */
  icon: string | undefined;
};

/** What a search for applications offers: the applications and bookmarks. */
export type FoundApps = {
  apps: readonly DesktopEntry[];
  bookmarks: readonly Bookmark[];
};
