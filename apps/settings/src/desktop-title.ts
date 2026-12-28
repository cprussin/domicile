/** A desktop's folder name as a person reads it: `rainy-library` is Rainy library. */
export const desktopTitle = (name: string): string => {
  const words = name.replaceAll("-", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};
