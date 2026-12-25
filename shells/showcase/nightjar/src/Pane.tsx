import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { ReactNode } from "react";

type Props = {
  title: ReactNode;
  /** In the border's top right and bottom right. */
  corner?: ReactNode;
  foot?: ReactNode;
  active: boolean;
  box: Box;
  z?: number;
  children: ReactNode;
};

/** A box with its title in its border, that the desk draws in itself. */
export const Pane = ({
  active,
  box,
  children,
  corner,
  foot,
  title,
  z,
}: Props) => (
  <section
    className="pane"
    data-active={active}
    style={{
      height: box.height,
      left: box.x,
      top: box.y,
      width: box.width,
      zIndex: z,
    }}
  >
    <div className="title">{title}</div>
    {corner === undefined ? undefined : <div className="corner">{corner}</div>}
    <div className="inside">{children}</div>
    {foot === undefined ? undefined : <div className="foot">{foot}</div>}
  </section>
);
