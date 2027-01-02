"use client";

import { CopyButton } from "@domicile-desktop/site-kit/CopyButton";

import { css } from "../../styled-system/css";
import { store } from "../docs/DocTabs";

/** Runs Manganese in a window on the desktop you have. */
export const TRY = "nix run github:cprussin/domicile/release#manganese";

const GUIDE = "/docs/manganese/install";

/** The guide's tab for each distribution, by its label there. */
const TABS = ["Debian and Ubuntu", "Fedora", "openSUSE", "Arch", "NixOS"];

/**
 * How to try Domicile, the same wherever it's offered: the one command, how to
 * install it instead, and what to know first.
 */
export const TrySteps = () => (
  <div className={stepsStyles}>
    <p>
      Keep the session you&apos;re in. With{" "}
      <a href="https://nixos.org/download" rel="noopener" target="_blank">
        Nix
      </a>
      , Manganese runs in a window on it, and nothing is installed:
    </p>
    <div className={commandStyles}>
      <code>{TRY}</code>
      <CopyButton text={TRY} />
    </div>
    <p>Or install it:</p>
    <ul className={tabsStyles}>
      {TABS.map((label) => (
        <li key={label}>
          <a
            href={GUIDE}
            onClick={() => {
              store(label);
            }}
            rel="noopener"
            target="_blank"
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
    <p className={caveatsStyles}>
      <a href={`${GUIDE}#try-it-first`} rel="noopener" target="_blank">
        Before you run it
      </a>
      : Ubuntu needs an AppArmor profile, and with the Nix command alone the
      screen doesn&apos;t lock.
    </p>
  </div>
);

const stepsStyles = css({
  "& p a": { color: "accent", textDecoration: "underline" },
  display: "grid",
  gap: 4,
});
// Dark in both themes, as code blocks are.
const commandStyles = css({
  "& button": { color: "syntax.plain" },
  "& code": {
    _before: { color: "syntax.function", content: '"$ "' },
    fontFamily: "code",
    fontSize: "sm",
    minInlineSize: 0,
    overflowX: "auto",
    whiteSpace: "nowrap",
  },
  alignItems: "center",
  backgroundColor: "syntax.ground",
  border: "1px solid {colors.border}",
  borderRadius: "lg",
  color: "syntax.plain",
  display: "grid",
  gap: 3,
  gridTemplateColumns: "minmax(0, 1fr) auto",
  paddingBlock: 2.5,
  paddingInlineEnd: 2.5,
  paddingInlineStart: 4,
});
const tabsStyles = css({
  "& a": {
    _hover: { borderColor: "accent" },
    borderRadius: "full",
    borderWidth: "1px",
    display: "block",
    fontSize: "sm",
    paddingBlock: 1,
    paddingInline: 3,
  },
  display: "flex",
  flexWrap: "wrap",
  gap: 2,
  listStyle: "none",
  padding: 0,
});
const caveatsStyles = css({ color: "muted", fontSize: "sm" });
