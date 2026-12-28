import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type { UnlockRefused } from "@domicile-desktop/sdk/system";
import { UnlockRefusal } from "@domicile-desktop/sdk/system";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { LockForm } from "./LockForm";

const desk = async () => {
  const fake = new FakeDesktop();
  const refusals = fakeListening<UnlockRefused>();
  fake.answer("session.unlockRefusals", refusals.answer);
  fake.answer("windows.setStates", () => Ok("set"));
  render(
    <FakeDomicile fake={fake}>
      <LockForm />
    </FakeDomicile>,
  );
  await act(async () => {
    fake.set({ session: { locked: true } });
    await Bun.sleep(0);
  });
  return { fake, refusals };
};

describe("LockForm", () => {
  it("shows only while the desk is locked, with the keyboard in its field", async () => {
    const { fake } = await desk();
    expect(screen.getByLabelText("Passphrase")).toHaveFocus();
    act(() => {
      fake.set({ session: { locked: false } });
    });
    expect(screen.queryByLabelText("Passphrase")).toBeNull();
  });

  it("draws a dot for each character typed, and offers them", async () => {
    const { fake } = await desk();
    act(() => {
      fake.set({ session: { passphraseLength: 7 } });
    });
    const field = screen.getByLabelText("Passphrase");
    expect(field).toHaveValue("•".repeat(7));
    fireEvent.submit(field);
    expect(fake.calls).toContainEqual(["session.unlock"]);
  });

  it("says why a passphrase was refused", async () => {
    const { fake, refusals } = await desk();
    act(() => {
      fake.set({ session: { checkingPassphrase: true } });
    });
    expect(screen.getByRole("status")).toHaveTextContent("Checking…");
    await act(async () => {
      refusals.say({
        failures: 1,
        refusal: UnlockRefusal.WrongPassphrase,
        retryInMs: 0,
      });
      await Bun.sleep(0);
      fake.emit("session.lockchange");
    });
    expect(screen.getByRole("status")).toHaveTextContent("Wrong passphrase");
  });

  it("takes the keyboard back when it goes elsewhere", async () => {
    await desk();
    const field = screen.getByLabelText("Passphrase");
    act(() => {
      field.blur();
    });
    expect(field).toHaveFocus();
  });
});
