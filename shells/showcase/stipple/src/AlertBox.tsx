import type { ReactNode } from "react";

type Props = {
  picture: ReactNode;
  children: ReactNode;
};

/** A dialog in its double border, for the desk to place. */
export const AlertBox = ({ children, picture }: Props) => (
  <div className="alert">
    <div className="alert-inside">
      <div className="alert-picture">{picture}</div>
      <div className="alert-words">{children}</div>
    </div>
  </div>
);
