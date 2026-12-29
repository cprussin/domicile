import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type { Link } from "@domicile-desktop/sdk/shell-command";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { act, renderHook } from "@testing-library/react";

import type { InboxReading } from "./inbox";
import { Inbox, InboxReading as Reading } from "./inbox";
import { useMailLinks } from "./useMailLinks";

const LINK = "mailto:alex@example.com";

const settled = () =>
  act(() => new Promise<void>((done) => setTimeout(done, 0)));

/** An inbox that keeps what it was asked to write. */
const mailInbox = (name: string, account: string, written: string[][]) =>
  Inbox.Watched({
    account,
    icon: EnvelopeSimpleIcon,
    name,
    notifiesAs: name,
    open: () => undefined,
    read: () => {
      throw new Error("not read");
    },
    write: (_, link, from) => {
      written.push([name, link, from]);
    },
  });

const hook = (
  inboxes: readonly Inbox[],
  readings: readonly (InboxReading | undefined)[],
) => {
  const fake = new FakeDesktop();
  const links = fakeListening<Link>();
  fake.answer("shell.links", links.answer);
  const rendered = renderHook(() =>
    useMailLinks(fake.domicile, inboxes, readings),
  );
  return { fake, links, rendered };
};

/** Hand `url` to the shell as the compositor would. */
const handOver = async (
  links: ReturnType<typeof fakeListening<Link>>,
  url: string,
) => {
  links.say({ appId: "slack", url });
  await settled();
};

describe(useMailLinks, () => {
  it("claims mailto links, and asks which address to write one from", async () => {
    const written: string[][] = [];
    const { fake, links, rendered } = hook(
      [
        mailInbox("Home", "me@home.net", written),
        mailInbox("Work", "me@work.com", written),
      ],
      [
        Reading.Counted(
          1,
          0,
          [],
          ["me@home.net", "alias@domicile-desktop.com"],
        ),
        undefined,
      ],
    );

    await handOver(links, LINK);

    expect(fake.calls).toStrictEqual([["shell.links", ["mailto"]]]);
    expect(rendered.result.current.asking?.link).toBe(LINK);
    expect(rendered.result.current.asking?.appId).toBe("slack");
    expect(
      rendered.result.current.senders.map(({ address, inbox }) => [
        inbox,
        address,
      ]),
    ).toStrictEqual([
      ["Home", "me@home.net"],
      ["Home", "alias@domicile-desktop.com"],
      ["Work", "me@work.com"],
    ]);

    act(() => {
      rendered.result.current.choose({
        address: "alias@domicile-desktop.com",
        icon: EnvelopeSimpleIcon,
        inbox: "Home",
      });
    });

    expect(written).toStrictEqual([
      ["Home", LINK, "alias@domicile-desktop.com"],
    ]);
    expect(rendered.result.current.asking).toBeUndefined();
    expect(rendered.result.current.lastChoice).toMatchObject({
      address: "alias@domicile-desktop.com",
      inbox: "Home",
    });
  });

  it("writes at once from the one address there is", async () => {
    const written: string[][] = [];
    const { links, rendered } = hook(
      [mailInbox("Home", "me@home.net", written)],
      [undefined],
    );

    await handOver(links, LINK);

    expect(written).toStrictEqual([["Home", LINK, "me@home.net"]]);
    expect(rendered.result.current.asking).toBeUndefined();
  });

  it("asks for a link a page opened", () => {
    const written: string[][] = [];
    const { rendered } = hook(
      [
        mailInbox("Home", "me@home.net", written),
        mailInbox("Work", "me@work.com", written),
      ],
      [undefined, undefined],
    );

    act(() => {
      rendered.result.current.open(LINK);
    });

    expect(rendered.result.current.asking).toStrictEqual({
      appId: undefined,
      link: LINK,
    });
  });

  it("drops a link when canceled", async () => {
    const written: string[][] = [];
    const { links, rendered } = hook(
      [
        mailInbox("Home", "me@home.net", written),
        mailInbox("Work", "me@work.com", written),
      ],
      [undefined, undefined],
    );
    await handOver(links, LINK);

    act(() => {
      rendered.result.current.cancel();
    });

    expect(rendered.result.current.asking).toBeUndefined();
    expect(written).toStrictEqual([]);
  });

  it("opens mailto links, in any case", () => {
    const { rendered } = hook(
      [mailInbox("Home", "me@home.net", [])],
      [undefined],
    );

    expect(rendered.result.current.opens(LINK)).toBe(true);
    expect(rendered.result.current.opens("MAILTO:a@example.com")).toBe(true);
    expect(rendered.result.current.opens("zoommtg://zoom.us/join")).toBe(false);
  });

  it("claims and opens nothing when no inbox writes email", async () => {
    const { fake, rendered } = hook([], []);
    await settled();

    expect(fake.calls).toStrictEqual([]);
    expect(rendered.result.current.opens(LINK)).toBe(false);
  });
});
