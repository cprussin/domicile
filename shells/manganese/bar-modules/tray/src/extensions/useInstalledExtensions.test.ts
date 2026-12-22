import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, renderHook } from "@testing-library/react";

import { useInstalledExtensions } from "./useInstalledExtensions";

const darkReader = {
  configured: [],
  enabled: true,
  fileAccess: undefined,
  fromConfig: false,
  icon: "data:image/png;base64,iVBORw0KGgo=",
  id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  name: "Dark Reader",
  optionsUrl: undefined,
  siteAccess: undefined,
  sites: [],
  userScripts: undefined,
};

describe("useInstalledExtensions", () => {
  it("has none until the engine has said", () => {
    const fake = new FakeDesktop();

    const { result } = renderHook(() => useInstalledExtensions(fake.domicile));

    expect(result.current).toStrictEqual([]);
  });

  it("is the list last said", () => {
    const fake = new FakeDesktop();
    const { result } = renderHook(() => useInstalledExtensions(fake.domicile));

    act(() => {
      fake.set({ extensions: { installed: [darkReader] } });
    });

    expect(result.current.map(({ name }) => name)).toStrictEqual([
      "Dark Reader",
    ]);
  });
});
