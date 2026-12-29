import { describe, expect, it } from "bun:test";

import { pagePromptWords } from "./page-prompt-words";

const words = (site: string) =>
  pagePromptWords({
    details: [],
    kind: "file-edit",
    pin: "",
    site,
    subject: "notes.md",
  });

describe("pagePromptWords", () => {
  it("keeps a site's name as it is", () => {
    const { message, title } = words("vscode.dev");
    expect(title).toBe("Let vscode.dev edit notes.md?");
    expect(message).toStartWith("vscode.dev will be able to");
  });

  it("starts a sentence with a capital", () => {
    const { message, title } = words("this site");
    expect(title).toBe("Let this site edit notes.md?");
    expect(message).toStartWith("This site will be able to");
  });
});
