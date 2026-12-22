import { describe, expect, it, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Calendar } from "./Calendar";

const TODAY = new Date(2026, 9, 9).getTime();

const renderCalendar = () => {
  const onPick = mock<(day: number) => void>();
  render(
    <Calendar
      onPick={onPick}
      picked={undefined}
      today={TODAY}
      visited={new Set([TODAY])}
    />,
  );
  return { onPick, user: userEvent.setup() };
};

const day = (name: string) => screen.getByRole("button", { name });

describe(Calendar, () => {
  it("offers this month's days up to today", () => {
    renderCalendar();
    expect(screen.getByText("October 2026")).toBeInTheDocument();
    expect(day("Friday, October 9, 2026, visited")).toBeEnabled();
    expect(day("Saturday, October 10, 2026")).toBeDisabled();
    expect(day("Later month")).toHaveAttribute("aria-disabled", "true");
  });

  it("picks a day of an earlier month", async () => {
    const { onPick, user } = renderCalendar();
    await user.click(day("Earlier month"));
    await user.click(day("Wednesday, September 30, 2026"));
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 8, 30).getTime());
  });

  it("keeps focus on Later month as it reaches this month", async () => {
    const { user } = renderCalendar();
    await user.click(day("Earlier month"));
    await user.click(day("Later month"));
    expect(screen.getByText("October 2026")).toBeInTheDocument();
    const later = day("Later month");
    // `disabled` would drop the focus in a browser.
    expect(later).not.toHaveAttribute("disabled");
    expect(later).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("October 2026")).toBeInTheDocument();
  });

  it("moves by day and week with the arrow keys, no later than today", async () => {
    const { user } = renderCalendar();
    day("Friday, October 9, 2026, visited").focus();
    await user.keyboard("{ArrowRight}");
    expect(day("Friday, October 9, 2026, visited")).toHaveFocus();
    await user.keyboard("{ArrowLeft}{ArrowUp}{ArrowUp}");
    expect(day("Thursday, September 24, 2026")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(day("Thursday, October 1, 2026")).toHaveFocus();
  });

  it("has one day in the tab order", () => {
    renderCalendar();
    expect(document.querySelectorAll("[data-day][tabindex='0']")).toHaveLength(
      1,
    );
  });
});
