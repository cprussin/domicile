import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MarkupTools } from "./MarkupTools";
import { Mark } from "./marks";
import { useMarkup } from "./useMarkup";

const BOX = Mark.Box([0, 0], [1, 1], "red", 4);

/** The tools, and a button that draws a box as a drag would. */
const Tools = () => {
  const markup = useMarkup("desk", true);
  return (
    <>
      <MarkupTools {...markup} />
      <button
        onClick={() => {
          markup.mark(BOX);
        }}
        type="button"
      >
        Draw
      </button>
      <output>{`${String(markup.marking.marks.length)} ${markup.color}`}</output>
    </>
  );
};

describe(MarkupTools, () => {
  it("picks a tool and a color", async () => {
    render(<Tools />);
    expect(screen.getByRole("button", { name: "Select" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Pen" }));
    expect(screen.getByRole("button", { name: "Pen" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Yellow" }));
    expect(screen.getByRole("status")).toHaveTextContent("0 #facc15");
  });

  it("picks any other color", async () => {
    render(<Tools />);
    await userEvent.click(screen.getByRole("button", { name: "Custom color" }));
    const hex = screen.getByLabelText("Hex");
    await userEvent.clear(hex);
    await userEvent.type(hex, "1971c2{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("0 #1971c2");
    expect(
      screen.getByRole("button", { name: "Custom color, #1971c2" }),
    ).toBeVisible();
  });

  it("undoes and redoes, each only when there is something to", async () => {
    render(<Tools />);
    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "Redo" });
    expect(redo).toBeDisabled();
    await userEvent.click(undo);
    expect(screen.getByRole("status")).toHaveTextContent(/^0 /);
    expect(undo).toBeDisabled();
    await userEvent.click(redo);
    expect(screen.getByRole("status")).toHaveTextContent(/^1 /);
  });

  it("undoes at Ctrl+Z and redoes at Ctrl+Shift+Z", async () => {
    render(<Tools />);
    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.getByRole("status")).toHaveTextContent(/^0 /);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(screen.getByRole("status")).toHaveTextContent(/^1 /);
  });

  it("undoes on the Z key of a layout that types no Latin letters", async () => {
    render(<Tools />);
    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    fireEvent.keyDown(document, { code: "KeyZ", ctrlKey: true, key: "я" });
    expect(screen.getByRole("status")).toHaveTextContent(/^0 /);
  });
});
