import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { useState } from "react";

import { SearchField } from "./SearchField";

describe(SearchField, () => {
  it("searches for what is typed, under the name it is given", async () => {
    const { user } = renderField();
    await user.type(field(), "tax");
    expect(field()).toHaveValue("tax");
    expect(field()).toHaveAttribute("placeholder", "Search history");
  });

  it("empties with its button", async () => {
    const { user } = renderField();
    await user.type(field(), "tax");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(field()).toHaveValue("");
  });

  it("empties on Escape, then loses focus on the next", async () => {
    const { user } = renderField();
    await user.type(field(), "tax");
    await user.keyboard("{Escape}");
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(field()).not.toHaveFocus();
  });

  describe("as the window's own search", () => {
    it("takes focus on / and Ctrl+F, with its text selected", async () => {
      const { user } = renderField({ hotkey: true });
      await user.keyboard("/");
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue("");
      await user.type(field(), "tax");
      await user.click(document.body);
      await user.keyboard("{Control>}f{/Control}");
      await user.keyboard("bank");
      expect(field()).toHaveValue("bank");
    });

    it("takes focus on Ctrl+F's key on a Russian layout", () => {
      renderField({ hotkey: true });
      fireEvent.keyDown(document.body, {
        code: "KeyF",
        ctrlKey: true,
        key: "а",
      });
      expect(field()).toHaveFocus();
    });

    it("leaves / to another text field, and takes it from a radio button", async () => {
      const { user } = renderField({ hotkey: true });
      const other = screen.getByRole("textbox", { name: "Name" });
      await user.type(other, "a/b");
      expect(other).toHaveValue("a/b");
      await user.click(screen.getByRole("radio", { name: "Glass" }));
      await user.keyboard("/");
      expect(field()).toHaveFocus();
    });

    it("leaves / to an app that uses it, and shows its other key", async () => {
      const { user } = renderField({ hotkey: true, slash: false });
      await user.keyboard("/");
      expect(field()).not.toHaveFocus();
      expect(screen.getByText("Ctrl F")).toBeInTheDocument();
      await user.keyboard("{Control>}f{/Control}");
      expect(field()).toHaveFocus();
    });

    it("stays out of a dialog's way", async () => {
      const { user } = renderField({ hotkey: true });
      await user.click(screen.getByRole("button", { name: "Replace" }));
      await user.keyboard("/{Control>}f{/Control}");
      expect(field()).not.toHaveFocus();
    });

    it("shows its key while it is empty", async () => {
      const { user } = renderField({ hotkey: true });
      expect(screen.getByText("/")).toBeInTheDocument();
      await user.type(field(), "tax");
      expect(screen.queryByText("/")).toBeNull();
    });
  });

  it("takes no key and shows none otherwise", async () => {
    const { user } = renderField();
    await user.keyboard("/");
    expect(field()).not.toHaveFocus();
    expect(screen.queryByText("/")).toBeNull();
  });
});

const field = () => screen.getByRole("searchbox", { name: "Search history" });

const renderField = (
  props: Pick<ComponentProps<typeof SearchField>, "hotkey" | "slash"> = {},
) => {
  render(<Searched {...props} />);
  return { user: userEvent.setup() };
};

const Searched = (
  props: Pick<ComponentProps<typeof SearchField>, "hotkey" | "slash">,
) => {
  const [search, setSearch] = useState("");
  return (
    <>
      <SearchField
        {...props}
        label="Search history"
        onSearch={setSearch}
        search={search}
      />
      <input aria-label="Name" />
      <input aria-label="Glass" type="radio" />
      <div role="dialog">
        <button type="button">Replace</button>
      </div>
    </>
  );
};
