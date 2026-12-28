import { useEffect, useRef } from "react";

import type { Clip } from "./clip";
import { clipText } from "./clip";
import type { Carried } from "./drag";

type Options = {
  clip: Clip;
  onPaste: (carried: Carried) => void;
  /** The paths picked. */
  paths: readonly string[];
};

/** Ctrl+C, Ctrl+X and Ctrl+V of files, but in a field or a picked text. */
export const useClipboard = (options: Options) => {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  }, [options]);
  useEffect(() => {
    const take = (cut: boolean) => (event: ClipboardEvent) => {
      const { clip, paths } = latest.current;
      if (
        !isText(event) &&
        paths.length > 0 &&
        document.getSelection()?.isCollapsed !== false
      ) {
        const carried = { cut, paths: [...paths] };
        event.preventDefault();
        event.clipboardData?.setData("text/plain", clipText(carried));
        clip.write(carried);
      }
    };
    const paste = (event: ClipboardEvent) => {
      const { clip, onPaste } = latest.current;
      const carried = clip.read();
      if (
        !isText(event) &&
        carried !== undefined &&
        event.clipboardData?.getData("text/plain") === clipText(carried)
      ) {
        event.preventDefault();
        onPaste(carried);
      }
    };
    const [copy, cut] = [take(false), take(true)];
    document.addEventListener("copy", copy);
    document.addEventListener("cut", cut);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", cut);
      document.removeEventListener("paste", paste);
    };
  }, []);
};

const isText = ({ target }: ClipboardEvent): boolean =>
  target instanceof Element && target.closest("input, textarea") !== null;
