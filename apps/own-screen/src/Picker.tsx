import { FilePicker } from "@domicile-desktop/sdk-component-library/FilePicker";
import type { FileRequest } from "@domicile-desktop/sdk-component-library/file-request";
import { useEffect, useRef } from "react";

import { css } from "../styled-system/css";

/** The file dialog, as large as the screen allows, with the keyboard. */
export const Picker = ({ request }: { request: FileRequest }) => {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <div className={styles}>
      <FilePicker ref={box} request={request} scrim={false} />
    </div>
  );
};

const styles = css({
  blockSize: "full",
  inlineSize: "full",
  position: "relative",
});
