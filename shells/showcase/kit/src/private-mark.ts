/**
 * Marks what names a private window's page, such as its title:
 * `data-domicile-private`, which an agent's screenshot blacks out.
 */
export const privateMark = (
  isPrivate: boolean | undefined,
): { "data-domicile-private"?: "" } =>
  isPrivate === true ? { "data-domicile-private": "" } : {};
