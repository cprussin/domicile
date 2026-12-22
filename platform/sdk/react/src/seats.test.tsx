import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, render, screen } from "@testing-library/react";

import { DomicileProvider } from "./domicile-provider";
import { useSeats } from "./seats";

const Agents = () => {
  const seats = useSeats();
  return (
    <span>
      {seats === undefined
        ? "unknown"
        : seats.map(({ name }) => name).join(", ") || "none"}
    </span>
  );
};

describe("useSeats", () => {
  it("is every agent seat, following each that comes or goes", () => {
    const fake = new FakeDesktop();
    render(
      <DomicileProvider domicile={fake.domicile}>
        <Agents />
      </DomicileProvider>,
    );
    expect(screen.getByText("unknown")).toBeInTheDocument();

    act(() => {
      fake.set({
        seats: {
          list: [
            {
              asking: undefined,
              focused: undefined,
              holds: [],
              id: "agent-3",
              name: "Claude Code",
              pointer: undefined,
              taken: [],
            },
          ],
        },
      });
    });
    expect(screen.getByText("Claude Code")).toBeInTheDocument();

    act(() => {
      fake.set({ seats: { list: [] } });
    });
    expect(screen.getByText("none")).toBeInTheDocument();
  });
});
