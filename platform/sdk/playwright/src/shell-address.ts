/**
 * Whether `url` is the shell's page: `domicile://shell/`, or an address of its
 * own, `domicile://shell-<id>/`, for a shell that may do only what it lists.
 */
export const isShellAddress = (url: string): boolean =>
  /^domicile:\/\/shell(-[^/]+)?\//u.test(url);
