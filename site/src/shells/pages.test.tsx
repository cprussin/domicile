import { describe, expect, test } from "bun:test";

import { render, screen, within } from "@testing-library/react";

import { GALLERY } from "./fixtures";
import { SharePage } from "./SharePage";
import { ShellPage } from "./ShellPage";
import { ShellsPage } from "./ShellsPage";

describe("the gallery", () => {
  test("shows each shell with what it's like, linking to its page", () => {
    render(<ShellsPage gallery={GALLERY} />);
    const link = screen.getByRole("link", { name: /Harbor/ });
    expect(link).toHaveAttribute("href", "/shells/harbor");
    expect(link).toHaveTextContent("A dock on the left and a calm view.");
  });

  test("starts with manganese and ends with how to share one", () => {
    render(<ShellsPage gallery={GALLERY} />);
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/manganese");
    expect(links.at(-1)).toHaveAttribute("href", "/shells/share");
  });

  test("shows each shell's pictures, dark and light", () => {
    render(<ShellsPage gallery={GALLERY} />);
    const link = screen.getByRole("link", { name: /Harbor/ });
    expect(
      [...link.querySelectorAll("img")].map((picture) => picture.src),
    ).toEqual([
      "https://media.domicile-desktop.com/1/harbor-dark.png",
      "https://media.domicile-desktop.com/2/harbor-light.png",
    ]);
  });

  test("leaves out a shell taken down", () => {
    render(<ShellsPage gallery={GALLERY} />);
    expect(screen.queryByText("Magpie")).toBeNull();
  });
});

describe("a shell's page", () => {
  const harbor = () => render(<ShellPage gallery={GALLERY} slug="harbor" />);
  const under = (heading: string) =>
    within(
      screen
        .getByRole("heading", { name: heading })
        .closest("section") as HTMLElement,
    );

  test("says who made it and how to run it", () => {
    harbor();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Harbor",
    );
    expect(screen.getByText(/By harbor-desktop/)).toBeInTheDocument();
    expect(screen.getByText("domicile harbor-shell@2.4.0")).toBeInTheDocument();
  });

  test("opens it in Settings", () => {
    harbor();
    expect(
      screen.getByRole("link", { name: "Open in Domicile" }),
    ).toHaveAttribute("href", "domicile-shell:harbor");
    expect(
      screen.getByText("Shows it in Settings, where you can try it."),
    ).toBeInTheDocument();
  });

  test("tells what it will ask for apart from what it can always do", () => {
    harbor();
    expect(
      under("It will ask to").getByText("See your screen"),
    ).toBeInTheDocument();
    expect(under("It can also").getByText("Control sound")).toBeInTheDocument();
  });

  test("names a permission it has no words for", () => {
    harbor();
    expect(
      under("It will ask to").getByText("Use “not-yet-known”"),
    ).toBeInTheDocument();
  });

  test("says where it comes from", () => {
    harbor();
    const facts = under("Where it comes from");
    expect(
      facts.getByRole("link", { name: "harbor-desktop/harbor-shell" }),
    ).toHaveAttribute(
      "href",
      "https://github.com/harbor-desktop/harbor-shell/tree/c0ffee1234567890c0ffee1234567890c0ffee12",
    );
    for (const fact of ["2.4.0, December 20, 2026", "2.1.0", "MIT"]) {
      expect(facts.getByText(fact)).toBeInTheDocument();
    }
    expect(facts.getByRole("link", { name: /Report/ })).toHaveAttribute(
      "href",
      expect.stringContaining("Harbor"),
    );
  });

  test("says why a newer version isn't shown", () => {
    harbor();
    expect(
      screen.getByText(
        "Version 2.5.0 isn't here yet. It asks for more: files.",
      ),
    ).toBeInTheDocument();
  });

  test("a shell that asks for nothing says so", () => {
    render(
      <ShellPage
        gallery={{
          ...GALLERY,
          shells: GALLERY.shells.map((shell) => ({
            ...shell,
            permissions: [],
          })),
        }}
        slug="harbor"
      />,
    );
    expect(screen.getByText("Nothing")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "It can also" })).toBeNull();
  });

  test("a shell taken down says why, and not how to run it", () => {
    render(<ShellPage gallery={GALLERY} slug="magpie" />);
    expect(
      screen.getByText("It sent what people copied to its maker."),
    ).toBeInTheDocument();
    expect(screen.queryByText("domicile magpie")).toBeNull();
  });
});

test("how to share a shell names each step in order", () => {
  render(<SharePage />);
  expect(
    screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
  ).toEqual([
    "Publish it on npm",
    "Add it to the gallery",
    "We take the pictures",
    "We check it",
  ]);
});
