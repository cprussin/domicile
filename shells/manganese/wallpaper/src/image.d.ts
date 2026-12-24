declare module "*.jpg" {
  /**
   * The image's URL in the built shell, or, under Next, a picture of it with
   * the URL as `src`. See `imageUrl`.
   */
  const image: string | { readonly src: string };
  export default image;
}
