import { usePictureUrl } from "@domicile-desktop/sdk-component-library/usePictureUrl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { css } from "../styled-system/css";
import type { Page } from "./documents";
import { TURNS } from "./making";
import type { PageFiles } from "./page-files";
import { cutRecipe } from "./recipe";
import type { PageMaker } from "./scanner-service";

type Props = {
  files: PageFiles;
  maker: Pick<PageMaker, "develop" | "remove">;
  pages: readonly Page[];
  /** Prints the window. */
  print: () => void;
  onDone: () => void;
  onFailure: (error: unknown) => void;
};

/** The most pixels a side: 300 an inch on a letter page. */
const LONGEST = 3300;

/**
 * The pages alone, one to a sheet, which only paper shows. Prints them once
 * they are all there.
 */
export const PrintPages = ({
  files,
  maker,
  onDone,
  onFailure,
  pages,
  print,
}: Props) => {
  const [paths, setPaths] = useState<readonly string[]>();
  const [drawn, setDrawn] = useState(0);
  // What the first render was given: the pages printed do not change.
  const job = useRef({ maker, onDone, onFailure, pages, print });

  useEffect(() => {
    const { maker, onFailure, pages } = job.current;
    const made: string[] = [];
    const make = async () => {
      for (const page of pages) {
        const { page: picture } = await maker.develop(
          page.path,
          cutRecipe(page.dpi, false, { turns: TURNS[page.turned] }),
          LONGEST,
        );
        made.push(picture.path);
      }
      setPaths(made);
    };
    make().catch(onFailure);
    return () => {
      maker.remove(made).catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: the pages are printed
        console.error("cannot delete the pages printed", error);
      });
    };
  }, []);

  const ready = paths !== undefined && drawn === paths.length;
  useEffect(() => {
    if (ready) {
      const { onDone, print } = job.current;
      // Comes back once the desktop's print dialog has.
      print();
      onDone();
    }
  }, [ready]);

  return createPortal(
    <div className={sheetsStyles} data-print="">
      {paths?.map((path) => (
        <Sheet
          files={files}
          key={path}
          onDrawn={() => {
            setDrawn((count) => count + 1);
          }}
          path={path}
        />
      ))}
    </div>,
    document.body,
  );
};

const Sheet = ({
  files,
  onDrawn,
  path,
}: {
  files: PageFiles;
  onDrawn: () => void;
  path: string;
}) => {
  const url = usePictureUrl(files, path);
  return url === undefined ? null : (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: hears when it is drawn, not the user
    <img alt="" className={pictureStyles} onLoad={onDrawn} src={url} />
  );
};

const sheetsStyles = css({
  "@media print": { display: "block" },
  // Not `none`, which would leave the pictures unread until it prints.
  "@media screen": {
    blockSize: 0,
    overflow: "hidden",
    position: "absolute",
    visibility: "hidden",
  },
});

const pictureStyles = css({
  blockSize: "100vh",
  breakAfter: "page",
  breakInside: "avoid",
  display: "block",
  inlineSize: "100%",
  objectFit: "contain",
});
