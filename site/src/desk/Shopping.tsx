"use client";

import { useState } from "react";

import { css } from "../../styled-system/css";

type Item = { id: number; name: string; got: boolean };

/**
 * A shopping list that works, for whoever gets to it first: the visitor, or
 * the agent of `agent-demo.ts`, which finds its way by `data-agent-uses`.
 */
export const Shopping = () => {
  const [items, setItems] = useState<readonly Item[]>([]);
  const [next, setNext] = useState(0);
  const add = (name: string) => {
    if (name !== "") {
      setItems([...items, { got: false, id: next, name }]);
      setNext(next + 1);
    }
  };
  return (
    <main className={pageStyles}>
      <header className={headStyles}>
        <h1 className={titleStyles}>Banana bread</h1>
        <button
          className={quietStyles}
          data-agent-uses="clear"
          disabled={items.length === 0}
          onClick={() => {
            setItems([]);
          }}
          type="button"
        >
          Clear
        </button>
      </header>
      <form
        className={formStyles}
        onSubmit={(event) => {
          event.preventDefault();
          const name = new FormData(event.currentTarget).get("name");
          add(typeof name === "string" ? name.trim() : "");
          event.currentTarget.reset();
        }}
      >
        <input
          aria-label="Add to the list"
          autoComplete="off"
          className={inputStyles}
          data-agent-uses="name"
          name="name"
          placeholder="Add to the list"
        />
        <button className={addStyles} data-agent-uses="add" type="submit">
          Add
        </button>
      </form>
      <ul className={listStyles}>
        {items.map(({ got, id, name }) => (
          <li key={id}>
            <label className={itemStyles}>
              <input
                checked={got}
                data-agent-uses={`got:${name}`}
                onChange={() => {
                  setItems(
                    items.map((item) =>
                      item.id === id ? { ...item, got: !got } : item,
                    ),
                  );
                }}
                type="checkbox"
              />
              <span data-got={got}>{name}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className={noteStyles}>
        A scripted demo: no AI is running here. Click in this window to take it
        over from Claude.
      </p>
    </main>
  );
};

const pageStyles = css({
  alignContent: "start",
  display: "grid",
  gap: 5,
  gridTemplateRows: "auto auto 1fr auto",
  marginInline: "auto",
  maxInlineSize: "2xl",
  minBlockSize: "100dvh",
  paddingBlock: 8,
  paddingInline: 6,
});
const headStyles = css({
  alignItems: "center",
  display: "flex",
  justifyContent: "space-between",
});
const titleStyles = css({
  fontFamily: "display",
  fontSize: "4xl",
  fontWeight: "bold",
  letterSpacing: "tight",
});
const quietStyles = css({
  _disabled: { opacity: 0.4 },
  color: "muted",
  cursor: { _disabled: "default", base: "pointer" },
});
const formStyles = css({ display: "flex", gap: 2 });
const inputStyles = css({
  // The agent's keyboard is in it: its own, so the visitor's focus stays put.
  "&[data-agent-typing]": { borderColor: "accent" },
  backgroundColor: "card",
  borderRadius: "lg",
  borderWidth: "1px",
  flexGrow: 1,
  minInlineSize: 0,
  paddingBlock: 2.5,
  paddingInline: 4,
});
const addStyles = css({
  backgroundColor: "accent",
  borderRadius: "lg",
  color: "background",
  cursor: "pointer",
  fontWeight: "semibold",
  paddingInline: 5,
});
const listStyles = css({
  alignContent: "start",
  display: "grid",
  gap: 2,
  listStyle: "none",
  padding: 0,
});
const itemStyles = css({
  "& [data-got=true]": { color: "muted", textDecoration: "line-through" },
  alignItems: "center",
  backgroundColor: "card",
  borderRadius: "lg",
  display: "flex",
  fontSize: "lg",
  gap: 3,
  paddingBlock: 2.5,
  paddingInline: 4,
});
const noteStyles = css({ color: "muted", fontSize: "sm", textWrap: "pretty" });
