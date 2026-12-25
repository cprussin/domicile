import { useEffect, useRef } from "react";

import type { ShownMenu } from "./page-commands";
import { privateMark } from "./private-mark";

/** A menu at its click, closed by a press outside it or Escape. */
export const ShownMenuList = ({ menu }: { menu: ShownMenu }) => {
  const { above = false, at, close, groups } = menu;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("button:enabled")?.focus();
  }, []);
  return (
    <div
      data-menu=""
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          close();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          step(event.currentTarget, event.key === "ArrowDown" ? 1 : -1);
        }
      }}
      ref={list}
      role="menu"
      style={{
        left: at.x,
        position: "absolute",
        ...(above ? { bottom: at.y } : { top: at.y }),
      }}
      tabIndex={-1}
    >
      {groups.map((group) => (
        <div data-menu-group="" key={group.map(({ label }) => label).join()}>
          {group.map(({ checked, disabled, isPrivate, keys, label, run }) => (
            // biome-ignore lint/a11y/useAriaPropsSupportedByRole: only an item with a checkbox's role is checked
            <button
              {...privateMark(isPrivate)}
              aria-checked={checked}
              disabled={disabled}
              key={label}
              onClick={run}
              // One item is lit, whether the pointer or a key picks it.
              onPointerMove={(event) => {
                event.currentTarget.focus();
              }}
              role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
              type="button"
            >
              {label}
              {keys === undefined ? undefined : <kbd>{keys}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
};

/** Moves the keyboard `by` items, around the ends. */
const step = (menu: HTMLElement, by: 1 | -1): void => {
  const items = [...menu.querySelectorAll<HTMLElement>("button:enabled")];
  const from = items.findIndex((item) => item.matches(":focus"));
  items.at((from + by) % items.length)?.focus();
};
