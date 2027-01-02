import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ObnoxiousSite } from "./ObnoxiousSite";

test("the shield gets rid of the junk, but not of the site's own newsletter", async () => {
  render(<ObnoxiousSite />);
  const cookies = () =>
    screen.getByText("We value your privacy.").closest("[data-gone]");
  const tracking = screen.getByText(/fbclid/);
  expect(cookies()).toHaveAttribute("data-gone", "false");
  expect(tracking).toBeVisible();

  await userEvent.click(screen.getByRole("switch", { name: "Shield" }));

  expect(cookies()).toHaveAttribute("data-gone", "true");
  expect(tracking).not.toBeVisible();
  expect(screen.getByText("Get our newsletter.")).toBeVisible();
  expect(
    screen.getByText(/^\d+ ads and trackers blocked$/),
  ).toBeInTheDocument();
});

test("pressing anything on the site opens another popup", async () => {
  render(<ObnoxiousSite />);
  expect(screen.getAllByText("Claim")).toHaveLength(1);

  await userEvent.click(screen.getByRole("button", { name: "Accept all" }));

  expect(screen.getAllByText("Claim")).toHaveLength(2);
});
