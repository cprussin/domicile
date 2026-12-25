import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { act, renderHook } from "@testing-library/react";

import { useRequests } from "./use-requests";

const REFUSED: SystemError = {
  kind: SystemErrorKind.Dbus,
  message: "org.bluez.Error.Failed: Page Timeout",
};

/** A request the test settles. */
const held = () => Promise.withResolvers<Result<"done", SystemError>>();

describe("useRequests", () => {
  it("marks a request pending until it settles", async () => {
    const { result } = renderHook(() => useRequests());
    const request = held();

    act(() => {
      result.current.run("connect", () => request.promise);
    });

    expect(result.current.pending("connect")).toBe(true);
    expect(result.current.pending("scan")).toBe(false);

    await act(async () => {
      request.resolve(Ok("done"));
      await request.promise;
    });

    expect(result.current.pending("connect")).toBe(false);
    expect(result.current.failed("connect")).toBeUndefined();
  });

  it("keeps a refusal until the request runs again", async () => {
    const { result } = renderHook(() => useRequests());

    await act(async () => {
      result.current.run("connect", () => Promise.resolve(Err(REFUSED)));
      await Bun.sleep(0);
    });

    expect(result.current.failed("connect")).toStrictEqual(REFUSED);

    const again = held();
    act(() => {
      result.current.run("connect", () => again.promise);
    });

    expect(result.current.failed("connect")).toBeUndefined();
  });

  // Such as a switch flipped twice before the first flip is answered.
  it("follows the last of two requests with one key", async () => {
    const { result } = renderHook(() => useRequests());
    const first = held();
    const second = held();

    act(() => {
      result.current.run("power", () => first.promise);
      result.current.run("power", () => second.promise);
    });
    await act(async () => {
      first.resolve(Err(REFUSED));
      await first.promise;
    });

    expect(result.current.pending("power")).toBe(true);
    expect(result.current.failed("power")).toBeUndefined();

    await act(async () => {
      second.resolve(Ok("done"));
      await second.promise;
    });

    expect(result.current.pending("power")).toBe(false);
    expect(result.current.failed("power")).toBeUndefined();
  });

  it("logs a request that throws", async () => {
    const logged = new Promise<unknown[]>((resolve) => {
      spyOnConsoleError().mockImplementationOnce((...args) => {
        resolve(args);
      });
    });
    const { result } = renderHook(() => useRequests());
    const broken = new Error("test: broken");

    await act(async () => {
      result.current.run("scan", () => Promise.reject(broken));
      await Bun.sleep(0);
    });

    expect(await logged).toStrictEqual([
      "[sdk]",
      "Failed to send scan",
      broken.stack,
    ]);
    expect(result.current.pending("scan")).toBe(false);
  });
});
