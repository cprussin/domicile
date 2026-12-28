import { WEBVIEW_SOUND_CHANGE_EVENT } from "@domicile-desktop/sdk/webview-element";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { SpeakerHighIcon } from "@phosphor-icons/react/dist/ssr/SpeakerHigh";
import { SpeakerXIcon } from "@phosphor-icons/react/dist/ssr/SpeakerX";
import { useEffect, useReducer } from "react";

import { css, cx } from "../styled-system/css";
import { tabButtonStyles } from "./tab-button-styles";
import { browserIdOf } from "./window";

type Props = {
  /** The windows its tab stands for: its own, or each in its group. */
  windows: readonly string[];
};

/**
 * The speaker on a tab whose page plays sound or is muted. A press mutes the
 * page's site, or lets it be heard, as Chrome's "Mute site" does. A page with
 * no site, such as an app's own, can't be muted, so its speaker is a picture.
 */
export const TabSound = ({ windows }: Props) => {
  const pages = useSounds(windows);
  const sites = pages.filter(hasSite);
  // A page a press can't mute doesn't keep the rest from being heard again.
  const pressed = sites.length === 0 ? pages : sites;
  const muted = pressed.every((page) => page.soundMuted);
  const Glyph = muted ? SpeakerXIcon : SpeakerHighIcon;

  if (pages.length === 0) {
    return undefined;
  } else if (sites.length === 0) {
    return (
      <Glyph
        aria-label={muted ? "Muted" : "Playing sound"}
        className={glyphStyles}
        role="img"
        size={14}
      />
    );
  } else {
    return (
      <span
        className={cx(buttonStyles, tabButtonStyles)}
        // A press here must not select the tab or start a drag.
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
      >
        <Button
          label={muted ? "Unmute site" : "Mute site"}
          onClick={() => {
            for (const page of sites) {
              page.setSiteMuted(!muted);
            }
          }}
          size="sm"
          variant="ghost"
        >
          <Glyph size={14} />
        </Button>
      </span>
    );
  }
};

/**
 * The pages of `windows` that play sound or are muted. Read on each render, and
 * again as any page's sound changes.
 */
const useSounds = (windows: readonly string[]) => {
  const [, reread] = useReducer((reads: number) => reads + 1, 0);

  useEffect(() => {
    document.addEventListener(WEBVIEW_SOUND_CHANGE_EVENT, reread);
    return () => {
      document.removeEventListener(WEBVIEW_SOUND_CHANGE_EVENT, reread);
    };
  }, []);

  const ids = new Set(windows.map(browserIdOf));
  return [...document.querySelectorAll("webview")].filter((view) => {
    // An app module's own <webview> names no window.
    const id = view.getAttribute("window");
    return id !== null && ids.has(id) && (view.playingSound || view.soundMuted);
  });
};

/** Whether the page has a site to mute. See `setSiteMuted`. */
const hasSite = (view: HTMLWebViewElement): boolean =>
  Object.keys(view.sitePermissions()).length > 0;

const buttonStyles = css({ display: "flex", flexShrink: 0 });

const glyphStyles = css({ color: "muted", flexShrink: 0 });
