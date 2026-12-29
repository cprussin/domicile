/**
 * Marks what names a private window's page, its title and icon among them:
 * `data-domicile-private`, which an agent's screenshot blacks out. See
 * `docs/AGENTS.md`.
 */
export const privateMark = (isPrivate: boolean) =>
  isPrivate ? { "data-domicile-private": "" } : {};
