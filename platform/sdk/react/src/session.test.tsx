import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, render, screen } from "@testing-library/react";

import { DomicileProvider } from "./domicile-provider";
import { useIdle, useLocked, usePassphrase } from "./session";

const Shows = () => (
  <span>{`idle ${useIdle() ?? "?"}, locked ${useLocked() ?? "?"}`}</span>
);

describe("useIdle and useLocked", () => {
  it("are undefined until the compositor says, then follow it", () => {
    const fake = new FakeDesktop();
    render(
      <DomicileProvider domicile={fake.domicile}>
        <Shows />
      </DomicileProvider>,
    );
    expect(screen.getByText("idle ?, locked ?")).toBeInTheDocument();

    act(() => {
      fake.set({ session: { idle: true, locked: false } });
    });

    expect(screen.getByText("idle true, locked false")).toBeInTheDocument();
  });
});

const Typed = () => {
  const { checking, length } = usePassphrase();
  return <span>{`${length} typed${checking ? ", checking" : ""}`}</span>;
};

describe("usePassphrase", () => {
  it("follows what is typed at the lock and its check", () => {
    const fake = new FakeDesktop();
    render(
      <DomicileProvider domicile={fake.domicile}>
        <Typed />
      </DomicileProvider>,
    );
    expect(screen.getByText("0 typed")).toBeInTheDocument();

    act(() => {
      fake.set({ session: { passphraseLength: 7 } });
    });
    expect(screen.getByText("7 typed")).toBeInTheDocument();

    act(() => {
      fake.set({ session: { checkingPassphrase: true } });
    });
    expect(screen.getByText("7 typed, checking")).toBeInTheDocument();
  });
});
