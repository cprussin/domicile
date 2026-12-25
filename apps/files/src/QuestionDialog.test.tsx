import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  mock,
} from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QuestionDialog } from "./QuestionDialog";
import { ClashAnswer, Question } from "./question";

describe(QuestionDialog, () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    // Real timers drop fake ones left, and happy-dom would wait for them.
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  /** One question, then another in its place. */
  const asked = () => {
    const [first, second] = [
      mock((_answer: ClashAnswer) => undefined),
      mock((_sure: boolean) => undefined),
    ];
    const { rerender } = render(
      <QuestionDialog question={Question.Clash(["a"], "Pictures", first)} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep both" }));
    expect(first).toHaveBeenCalledWith(ClashAnswer.KeepBoth);
    rerender(
      <QuestionDialog question={Question.Delete(["b"], false, second)} />,
    );
    return second;
  };

  it("takes a double press as the answer to one question", () => {
    const second = asked();
    const sure = () => screen.getByRole("button", { name: "Delete forever" });
    fireEvent.click(sure());
    expect(second).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(600);
    });
    fireEvent.click(sure());
    expect(second).toHaveBeenCalledWith(true);
  });

  it("takes no answer from a key held down", () => {
    asked();
    const press = { key: "Enter", repeat: true };
    // One not prevented presses the button.
    expect(
      fireEvent.keyDown(
        screen.getByRole("button", { name: "Delete forever" }),
        press,
      ),
    ).toBe(false);
  });
});
