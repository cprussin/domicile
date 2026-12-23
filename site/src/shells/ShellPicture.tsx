import { cva } from "../../styled-system/css";

type Props = {
  /** Its address; undefined until one is taken. */
  picture?: string | undefined;
  size: "card" | "page";
};

/** A shell on screen. Decorative: the name and description are beside it. */
export const ShellPicture = ({ picture, size }: Props) =>
  picture === undefined ? (
    <div aria-hidden="true" className={frameStyles({ size })} />
  ) : (
    <img alt="" className={frameStyles({ size })} src={picture} />
  );

const frameStyles = cva({
  base: {
    aspectRatio: "16 / 10",
    backgroundColor: "card",
    border: "1px solid {colors.border}",
    borderRadius: "xl",
    inlineSize: "100%",
    objectFit: "cover",
  },
  variants: {
    size: { card: {}, page: { marginBlockStart: 8 } },
  },
});
