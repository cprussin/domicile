import type { ReactNode } from "react";
import { useState } from "react";

/** The picture at `icon`, or `fallback` without one or when it can't load. */
export const IconOr = ({
  fallback,
  icon,
}: {
  fallback: ReactNode;
  icon: string | undefined;
}) => {
  const [failed, setFailed] = useState<string>();
  return icon === undefined || icon === failed ? (
    fallback
  ) : (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: `onError` is the image failing to load, not an interaction
    <img
      alt=""
      onError={() => {
        setFailed(icon);
      }}
      src={icon}
    />
  );
};
