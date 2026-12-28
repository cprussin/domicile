import type { AddressSuggestion } from "@domicile-desktop/manganese-address/address-suggestions";
import {
  AddressSuggestionKind,
  addressSuggestions,
} from "@domicile-desktop/manganese-address/address-suggestions";
import type { ConnectionSafety } from "@domicile-desktop/manganese-address/connection-safety";
import { typedAddress } from "@domicile-desktop/manganese-address/typed-address";
import type { SitePermission } from "@domicile-desktop/manganese-page-requests/site-permissions";
import type { PermissionRequest } from "@domicile-desktop/manganese-page-requests/usePermissionRequest";
import type { VisitedPage } from "@domicile-desktop/sdk/desktop/browser";
import type {
  WebViewAdBlocking,
  WebViewPermission,
  WebViewPermissionSetting,
  WebViewPrivacyProtection,
} from "@domicile-desktop/sdk/webview-element";
import { AnimatedCaretIcon } from "@domicile-desktop/sdk-component-library/AnimatedCaretIcon";
import { AnimatedMinusIcon } from "@domicile-desktop/sdk-component-library/AnimatedMinusIcon";
import { AnimatedPlusIcon } from "@domicile-desktop/sdk-component-library/AnimatedPlusIcon";
import { AnimatedReloadIcon } from "@domicile-desktop/sdk-component-library/AnimatedReloadIcon";
import type { Suggestion } from "@domicile-desktop/sdk-component-library/Autocomplete";
import { Autocomplete } from "@domicile-desktop/sdk-component-library/Autocomplete";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useVisitedPages } from "@domicile-desktop/sdk-react/use-visited-pages";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ClockCounterClockwise";
import { DetectiveIcon } from "@phosphor-icons/react/dist/ssr/Detective";
import { GlobeSimpleIcon } from "@phosphor-icons/react/dist/ssr/GlobeSimple";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { PuzzlePieceIcon } from "@phosphor-icons/react/dist/ssr/PuzzlePiece";
import type { CSSProperties, FormEvent, Ref, RefCallback } from "react";
import { useEffect, useState } from "react";
import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import { BlockedPopups } from "./BlockedPopups";
import { ConnectionIndicator } from "./ConnectionIndicator";
import { DownloadsBlocked } from "./DownloadsBlocked";
import type { ExtensionTyping } from "./extension-keywords";
import { extensionDoes } from "./extension-keywords";
import { HistoryButton } from "./HistoryButton";
import type { MediaDeviceChoice } from "./media-devices";
import { ProfileMenu } from "./ProfileMenu";
import type { PageHistoryChoice } from "./page-history";
import { RestingAddress } from "./RestingAddress";
import { SitePermissions } from "./SitePermissions";
import type { ShieldScope } from "./SiteShield";
import { SiteShield } from "./SiteShield";
import { useAddressDrop } from "./useAddressDrop";
import { useExtensionLine } from "./useExtensionLine";
import { useSelectOnFirstClick } from "./useSelectOnFirstClick";
import type { SitePrivacy } from "./useSitePrivacy";
import {
  isFullyZoomedIn,
  isFullyZoomedOut,
  isUnzoomed,
  zoomPercent,
} from "./zoom-steps";

/** What the profile button shows and does; see {@link ProfileMenu}. */
export type ProfileChoice = Omit<Parameters<typeof ProfileMenu>[0], "url">;

type Props = {
  /**
   * The address shown while the user is not typing: the current page, or the
   * pending one.
   *
   * Must come from the same report as `security` (see `useShownPage`), or the
   * lock could describe a different page, which enables address-bar spoofing.
   */
  address: string;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Whether the page may not download. See `useRefusedDownloads`. */
  downloadsBlocked: boolean;
  /**
   * The page's extensions with a keyword, which take what is typed after it,
   * or nothing from an engine without them. Must keep its identity until the
   * page changes.
   */
  extensionTyping?: ExtensionTyping | undefined;
  /**
   * The page's history, for Back's and Forward's menus, or nothing from an
   * engine without history entries.
   */
  history: PageHistoryChoice | undefined;
  /** Keeps the zoom controls at 100%, while the zoom popup hangs from them. */
  holdZoom: boolean;
  /** Whether the window is too small for a question. See `SitePermissions`. */
  cramped?: boolean | undefined;
  /** Whether the user sees the window. See `SitePermissions`. */
  inSight?: boolean | undefined;
  /**
   * The cameras and microphones the site permissions panel picks from, or
   * nothing from an engine without them.
   */
  mediaDevices?: MediaDeviceChoice | undefined;
  /** Whether the window is private, which the bar says in its own color. */
  isPrivate: boolean;
  /**
   * The page's browser profile and the others, for the profile button; or
   * nothing while the engine has not listed them, when a private page is
   * labeled Private instead.
   */
  profile?: ProfileChoice | undefined;
  /** How far the page has loaded, from 0 to 1. Shown only while `loading`. */
  loadProgress: number;
  /** Whether a page is loading, which turns Reload into Stop. */
  loading: boolean;
  onBack: () => void;
  /** Goes back in a new window, for a middle click on Back. */
  onBackInNewWindow: () => void;
  onForward: () => void;
  /** Goes forward in a new window, for a middle click on Forward. */
  onForwardInNewWindow: () => void;
  /** Gives the keyboard back to the page, on Escape in the address field. */
  onLeave: () => void;
  /** Loads `url`, already resolved from what was typed. */
  onNavigate: (url: string) => void;
  /** Opens a popup popup blocking stopped, as a click would. */
  onOpenBlockedPopup: (id: number) => void;
  /** Opens Settings, from the protections panel. */
  onOpenPrivacySettings: () => void;
  onReload: () => void;
  /** Sets the page's ad blocking for its site or this window. */
  /** Shows again everything the user hid on the page's site. */
  onShowHidden: () => void;
  onSetAdBlocking: (mode: WebViewAdBlocking | null, scope: ShieldScope) => void;
  /** Turns one of the page's protections on or off for its site or this window. */
  onSetPrivacyProtection: (
    protection: WebViewPrivacyProtection,
    on: boolean | null,
    scope: ShieldScope,
  ) => void;
  /** Opens the History app, from Back's and Forward's menus. */
  onShowAllHistory: () => void;
  /** Stores a site permission for the page's site. */
  onSetSitePermission: (
    permission: WebViewPermission,
    setting: WebViewPermissionSetting,
  ) => void;
  onStop: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  /** The name of the extension that asks {@link Props.permissionRequest}. */
  permissionAsker?: string | undefined;
  /** The permission request the page is waiting on, if any. */
  permissionRequest: PermissionRequest | undefined;
  /** The site permissions panel while it asks {@link Props.permissionRequest}. */
  permissionRequestRef?: RefCallback<HTMLElement> | undefined;
  /**
   * What the page blocks, for the protections button; nothing for a page
   * that is never blocked, which shows none.
   */
  privacy: SitePrivacy | undefined;
  /** The address field, which Ctrl+L and Alt+D focus with its text selected. */
  ref?: Ref<HTMLInputElement> | undefined;
  /** The browser's security state for {@link Props.address}. */
  security: ConnectionSafety;
  /** The page's site's permission settings. */
  sitePermissions: readonly SitePermission[];
  /**
   * The visited pages that match what is typed, in the page's profile. Must
   * keep its identity until the profile changes. See `useVisitedPages`.
   */
  suggestPages: (text: string) => Promise<readonly VisitedPage[]>;
  /** The addresses the window has shown, oldest first. */
  visited: readonly string[];
  /** The page zoom factor; 1 is 100%. */
  zoom: number;
};

/**
 * A browser window's toolbar: history controls, the page's browser profile,
 * address field with the connection and site permissions before it and the
 * protections after it, and zoom.
 * The desk's downloads show on the bar instead.
 *
 * Follows Chromium's layout, which users already know.
 */
export const AddressBar = ({
  address,
  canGoBack,
  canGoForward,
  downloadsBlocked,
  extensionTyping,
  history,
  holdZoom,
  cramped,
  inSight,
  isPrivate,
  loadProgress,
  loading,
  mediaDevices,
  onBack,
  onBackInNewWindow,
  onForward,
  onForwardInNewWindow,
  onLeave,
  onNavigate,
  onOpenBlockedPopup,
  onOpenPrivacySettings,
  onReload,
  onSetAdBlocking,
  onShowHidden,
  onSetPrivacyProtection,
  onSetSitePermission,
  onShowAllHistory,
  onStop,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  permissionAsker,
  permissionRequest,
  permissionRequestRef,
  privacy,
  profile,
  ref,
  security,
  sitePermissions,
  suggestPages,
  visited,
  zoom,
}: Props) => {
  // Typing is discarded when the address changes. Reset during render, not in
  // an effect, to avoid a frame showing stale text over the new page.
  const [edit, setEdit] = useState<Edit>({ address, typed: address });
  if (edit.address !== address) {
    setEdit({ address, typed: address });
  }
  const typed = edit.address === address ? edit.typed : address;
  const found = useVisitedPages(suggestPages, typed);
  const toExtension = useExtensionLine(
    extensionTyping,
    typed === address ? undefined : typed,
  );

  const type = (next: string) => {
    setEdit((last) => (last.handedOver ? last : { address, typed: next }));
  };
  // The user may type again.
  const { handedOver } = edit;
  useEffect(() => {
    if (handedOver) {
      setEdit({ address, typed: address });
    }
  }, [address, handedOver]);
  const drop = useAddressDrop(type);
  const selectOnFirstClick = useSelectOnFirstClick();

  // Enter on an empty line does nothing, as in other browsers.
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const action = typedAddress(typed);
    if (toExtension !== undefined) {
      take(Taken.ToExtension(toExtension.extension.id, toExtension.text));
    } else if (action !== undefined) {
      take(Taken.Page(action.url));
    }
  };

  const take = (taken: Taken) => {
    switch (taken.kind) {
      case TakenKind.Page: {
        onNavigate(taken.url);
        break;
      }
      case TakenKind.ToExtension: {
        extensionTyping?.enter(taken.id, taken.text);
        // The line is done with, whether or not the extension opens a page.
        setEdit({ address, handedOver: true, typed: address });
        onLeave();
        break;
      }
    }
  };

  return (
    <form
      className={barStyles}
      // An agent's screenshot hides a private window's address too.
      data-domicile-private={isPrivate ? "" : undefined}
      data-private={isPrivate ? "" : undefined}
      onSubmit={submit}
    >
      <div className={historyStyles}>
        <HistoryButton
          disabled={!canGoBack}
          history={history}
          isPrivate={isPrivate}
          label="Back"
          onShowAllHistory={onShowAllHistory}
          onStep={onBack}
          onStepInNewWindow={onBackInNewWindow}
        >
          <AnimatedCaretIcon pointing="left" size={16} />
        </HistoryButton>
        <HistoryButton
          disabled={!canGoForward}
          history={history}
          isPrivate={isPrivate}
          label="Forward"
          onShowAllHistory={onShowAllHistory}
          onStep={onForward}
          onStepInNewWindow={onForwardInNewWindow}
        >
          <AnimatedCaretIcon pointing="right" size={16} />
        </HistoryButton>
        {/* One button for Reload and Stop, since only one applies at a time. */}
        <Button
          label={loading ? "Stop" : "Reload"}
          onClick={loading ? onStop : onReload}
          rounded
          size="sm"
          variant="ghost"
        >
          <AnimatedReloadIcon loading={loading} size={16} />
        </Button>
      </div>
      {profile === undefined ? (
        isPrivate && (
          <span className={privateStyles}>
            <DetectiveIcon size={16} weight="fill" />
            Private
          </span>
        )
      ) : (
        <ProfileMenu {...profile} url={address} />
      )}
      <Autocomplete
        {...selectOnFirstClick}
        {...drop}
        aria-label="Address"
        autoComplete="off"
        // Highlights the first suggestion, which is what the typed text would
        // do (see `addressSuggestions`), so Enter takes it.
        //
        // Off for an empty line, where the list is only history: Enter then
        // reaches the form, which ignores it.
        autoHighlight={typed.trim() !== ""}
        filled
        // Puts the address back, as Chrome does, and hands the page the
        // keyboard. Stops base-ui's own Escape, which empties the field.
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventBaseUIHandler();
            type(address);
            onLeave();
          }
        }}
        onSuggestionTaken={take}
        onValueChange={type}
        prefixButtons={
          <>
            <ConnectionIndicator security={security} url={address} />
            <SitePermissions
              asker={permissionAsker}
              cramped={cramped}
              devices={mediaDevices}
              inSight={inSight}
              onSet={onSetSitePermission}
              permissions={sitePermissions}
              request={permissionRequest}
              requestRef={permissionRequestRef}
              url={address}
            />
          </>
        }
        ref={ref}
        resting={
          typed === address ? <RestingAddress address={address} /> : undefined
        }
        size="sm"
        spellCheck={false}
        // At the field's end, where Brave keeps its Shields.
        suffixButtons={
          <>
            {downloadsBlocked && (
              <DownloadsBlocked
                onAllowSite={() => {
                  onSetSitePermission("automatic-downloads", "allow");
                }}
                url={address}
              />
            )}
            {privacy !== undefined && (
              <>
                {privacy.blockedPopups.length > 0 && (
                  <BlockedPopups
                    onAllowSite={() => {
                      onSetPrivacyProtection("blockPopups", false, "site");
                      for (const popup of privacy.blockedPopups) {
                        if (popup.reason === "noClick") {
                          onOpenBlockedPopup(popup.id);
                        }
                      }
                    }}
                    onOpen={onOpenBlockedPopup}
                    popups={privacy.blockedPopups}
                    site={privacy.site}
                  />
                )}
                <SiteShield
                  onOpenSettings={onOpenPrivacySettings}
                  onReload={onReload}
                  onSet={onSetAdBlocking}
                  onSetProtection={onSetPrivacyProtection}
                  onShowHidden={onShowHidden}
                  privacy={privacy}
                />
              </>
            )}
          </>
        }
        // A private window offers nothing visited, its own pages included.
        suggestions={
          toExtension === undefined
            ? suggestionsFor(typed, isPrivate ? [] : visited, found)
            : extensionSuggestions(toExtension, typed)
        }
        value={typed}
      />
      {/* What Enter in the field presses when no suggestion takes it. A form
          without a submit button ignores Enter once it has a second text
          field, and base-ui keeps a hidden one beside the address. */}
      <button hidden type="submit" />
      {/* At the inline end, as in Chrome, and only while the page is
          zoomed or the zoom popup shows. Styled as a capsule beside
          the address field. */}
      {(!isUnzoomed(zoom) || holdZoom) && (
        <div aria-label="Zoom" className={zoomStyles} role="group">
          <Button
            disabled={isFullyZoomedOut(zoom)}
            label="Zoom out"
            onClick={onZoomOut}
            rounded
            size="xs"
            variant="ghost"
          >
            <AnimatedMinusIcon size={12} />
          </Button>
          <span aria-hidden className={dividerStyles} />
          {/* The zoom level; pressing it resets to 100%. Fixed width so the
            bar does not shift as the number changes. */}
          <span className={readoutStyles} data-part="level">
            <Button
              onClick={onZoomReset}
              rounded
              size="xs"
              title="Reset zoom"
              variant="ghost"
            >
              {zoomPercent(zoom)}
            </Button>
          </span>
          <span aria-hidden className={dividerStyles} />
          <Button
            disabled={isFullyZoomedIn(zoom)}
            label="Zoom in"
            onClick={onZoomIn}
            rounded
            size="xs"
            variant="ghost"
          >
            <AnimatedPlusIcon size={12} weight="bold" />
          </Button>
        </div>
      )}
      {loading && (
        <div
          aria-label="Loading"
          aria-valuenow={Math.round(loadProgress * 100)}
          className={loadingStyles}
          role="progressbar"
          style={filledTo(loadProgress)}
        />
      )}
    </form>
  );
};

/**
 * Inline style handing `progress` to `loadingStyles` as `--load-progress`.
 * Inline because Panda only extracts build-time literals.
 */
const filledTo = (
  progress: number,
): CSSProperties & Record<`--${string}`, string> => ({
  "--load-progress": String(progress),
});

/** What the user has done to the field over the page at `address`. */
type Edit = {
  address: string;
  /**
   * Whether an extension just took the line. The field, which is filled with a
   * suggestion only after it is taken, must not bring the line back.
   */
  handedOver?: true;
  typed: string;
};

enum TakenKind {
  Page,
  ToExtension,
}

/** What Enter or a suggestion does. */
const Taken = {
  /** Loads `url`. */
  Page: (url: string) => ({ kind: TakenKind.Page as const, url }),
  /** Hands `text` to extension `id`. */
  ToExtension: (id: string, text: string) => ({
    id,
    kind: TakenKind.ToExtension as const,
    text,
  }),
};

type Taken = ReturnType<(typeof Taken)[keyof typeof Taken]>;

/** The most of an extension's own suggestions the list shows. */
const MOST_FROM_EXTENSION = 5;

/** The list for a line an extension takes: the line itself, then its own. */
const extensionSuggestions = (
  {
    description,
    extension,
    suggestions,
    text,
  }: NonNullable<ReturnType<typeof useExtensionLine>>,
  typed: string,
): readonly Suggestion<Taken>[] => [
  {
    description: extension.name,
    icon: <PuzzlePieceIcon size={14} />,
    label: extensionDoes(description, text),
    text: typed,
    value: Taken.ToExtension(extension.id, text),
  },
  ...suggestions
    .slice(0, MOST_FROM_EXTENSION)
    .map(({ content, description: label }) => ({
      icon: <PuzzlePieceIcon size={14} />,
      // It may come from the user's own pages or accounts.
      label: <span data-domicile-private="">{label}</span>,
      text: `${extension.keyword} ${content}`,
      value: Taken.ToExtension(extension.id, content),
    })),
];

/** The suggestion list for the typed text. */
const suggestionsFor = (
  typed: string,
  visited: readonly string[],
  found: readonly VisitedPage[],
): readonly Suggestion<Taken>[] =>
  addressSuggestions(typed, visited, found).map((suggestion) =>
    lineFor(suggestion, typed),
  );

/**
 * One suggestion as a list line.
 *
 * `text` fills the field when the line is highlighted. For the line's own
 * action it is `typed`, spaces and all: that line is highlighted while the user
 * types, and any other text would replace theirs as the visited pages arrive.
 */
const lineFor = (
  suggestion: AddressSuggestion,
  typed: string,
): Suggestion<Taken> => {
  switch (suggestion.kind) {
    case AddressSuggestionKind.Search: {
      return {
        description: "Search",
        icon: <MagnifyingGlassIcon size={14} />,
        label: suggestion.query,
        text: typed,
        value: Taken.Page(suggestion.url),
      };
    }
    case AddressSuggestionKind.Site: {
      return {
        description: "Open",
        icon: <GlobeSimpleIcon size={14} />,
        label: suggestion.url,
        text: typed,
        value: Taken.Page(suggestion.url),
      };
    }
    case AddressSuggestionKind.Visited: {
      return {
        description: "Visited",
        icon: <ClockCounterClockwiseIcon size={14} />,
        // An agent's screenshot hides where the user has been.
        label: (
          <span data-domicile-private="">
            {suggestion.title !== "" && `${suggestion.title} · `}
            {suggestion.url}
          </span>
        ),
        text: suggestion.url,
        value: Taken.Page(suggestion.url),
      };
    }
  }
};

/** Too narrow for every control and the address, as a small popup is. */
const NARROW = "@container (max-width: 30rem)";

/** Too narrow for the history controls as well. */
const VERY_NARROW = "@container (max-width: 20rem)";

// The open tab's surface, so the bar reads as chrome, not page, and joins the
// tab above. A private window's bar is tinted its own color, so it is
// never mistaken for an ordinary one.
const barStyles = hstack({
  // In a narrow window a chip is its icon alone, still named, so the address
  // keeps its room.
  "@container (max-width: 36rem)": {
    "& [data-chip] > span": { srOnly: true },
  },
  // The address in 13px, the desktop's text size, rather than the field's.
  "& input[aria-label=Address]": { fontSize: "ui" },
  "&[data-private]": {
    backgroundColor:
      "color-mix(in oklab, {colors.private} 35%, {colors.background})",
    borderBlockEndColor: "private",
  },
  backgroundColor: "chrome",
  borderBlockEnd: "1px solid {colors.border}",
  containerType: "inline-size",
  flex: "none",
  gap: 2,
  paddingBlock: 1,
  paddingInline: 2,
  // Anchors the loading bar.
  position: "relative",
});

// A solid capsule before the address, so a private window says so in words
// as well as color.
const privateStyles = hstack({
  backgroundColor: "private",
  blockSize: 7,
  borderRadius: "full",
  color: "background",
  flex: "none",
  fontSize: "sm",
  fontWeight: "semibold",
  gap: 1,
  paddingInline: 2.5,
});

// Tighter than the bar's gap, so the three buttons read as one group.
const historyStyles = hstack({
  [NARROW]: { "& :disabled": { display: "none" } },
  [VERY_NARROW]: { display: "none" },
  flex: "none",
  gap: 0.5,
});

// Matches the address field's height, fill and corners. The buttons are a
// size smaller so they sit inside its edge.
const zoomStyles = hstack({
  // The level alone, which still resets the zoom.
  [NARROW]: { "& > :not([data-part=level])": { display: "none" } },
  backgroundColor: "card",
  blockSize: 7,
  borderRadius: "lg",
  flex: "none",
  gap: 1,
  paddingInline: 0.5,
});

// Fits the widest value, 500%, with fixed-width digits.
const readoutStyles = css({
  display: "inline-flex",
  fontVariantNumeric: "tabular-nums",
  justifyContent: "center",
  minInlineSize: 14,
});

const dividerStyles = css({
  backgroundColor: "border",
  blockSize: 3,
  flex: "none",
  inlineSize: "1px",
});

// A bar along the address bar's bottom edge, over the border, filled as far as
// the page has loaded. Grows from the left: `transform-origin` takes no
// logical keyword.
const loadingStyles = css({
  _before: {
    backgroundColor: "accent",
    content: '""',
    inset: 0,
    position: "absolute",
    transform: "scaleX(var(--load-progress))",
    transformOrigin: "left",
    transition: "transform {durations.normal} {easings.out}",
  },
  blockSize: 0.5,
  insetBlockEnd: "-1px",
  insetInline: 0,
  overflow: "hidden",
  pointerEvents: "none",
  position: "absolute",
});
