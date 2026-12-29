import { describe, expect, it } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";

import { fakeStorage } from "./fake-files";
import { marksIn } from "./marks";

describe(marksIn, () => {
  it("keeps the marks for the next window", () => {
    const storage = fakeStorage();
    expect(marksIn(storage).read()).toEqual({});
    const marks = { a: { file: "/b/c", folder: "/b" }, z: { folder: "/" } };
    marksIn(storage).write(marks);
    expect(marksIn(storage).read()).toEqual(marks);
  });

  it("starts afresh from what it can't read, and says so", () => {
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.setItem("marks", '["a"]');
    expect(marksIn(storage).read()).toEqual({});
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
