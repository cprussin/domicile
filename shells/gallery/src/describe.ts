// A listed shell in the words the site and Settings both show.

import {
  shellPermissionNamed,
  shellPermissionWords,
} from "@domicile-desktop/sdk-component-library/shell-permission-words";

import type { GalleryShell } from "./gallery-index";
import { isAsked } from "./permissions";

/** What a shell asks before doing, and what it can do without asking. */
export const describePermissions = (
  names: readonly string[],
): { always: string[]; asked: string[] } => {
  const permissions = names.map(describePermission);
  return {
    always: permissions.flatMap(({ asked, words }) => (asked ? [] : [words])),
    asked: permissions.flatMap(({ asked, words }) => (asked ? [words] : [])),
  };
};

// The index can name a permission newer than this copy of Settings. It counts
// as asked, so the page never makes it look like less than it is.
const describePermission = (
  name: string,
): { asked: boolean; words: string } => {
  const wanted = shellPermissionNamed(name);
  return wanted === undefined
    ? { asked: true, words: `Use “${name}”` }
    : {
        asked: isAsked(wanted.permission),
        words: shellPermissionWords(wanted).does,
      };
};

/** Who made a shell: the owner of its repository. */
export const madeBy = ({
  repository,
}: Pick<GalleryShell, "repository">): string =>
  repositoryName({ repository }).split("/")[0] ?? repository;

/** `owner/name`, the repository's name on GitHub. */
export const repositoryName = ({
  repository,
}: Pick<GalleryShell, "repository">): string =>
  repository.replace("https://github.com/", "");

/** The commit's own page of code, which the version was built from. */
export const sourceUrl = ({
  commit,
  repository,
}: Pick<GalleryShell, "commit" | "repository">): string =>
  `${repository}/tree/${commit}`;

/** Where to report a problem with a shell. */
export const reportUrl = ({ name }: Pick<GalleryShell, "name">): string =>
  `https://github.com/cprussin/domicile/issues/new?title=${encodeURIComponent(`Problem with the shell ${name}`)}`;

/** A version and the day it came out. */
export const versionLine = ({
  published,
  version,
}: Pick<GalleryShell, "published" | "version">): string =>
  `${version}, ${DATE.format(new Date(published))}`;

const DATE = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});
