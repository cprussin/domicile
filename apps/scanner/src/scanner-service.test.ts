import { describe, expect, it, mock } from "bun:test";
import { settled, started } from "@domicile-desktop/app-host-client/fake";
import type { ScannerService } from "./scanner-service";
import { Scanned, spawnedScannerService, troubleOf } from "./scanner-service";

const asking = <T>(ask: (service: ScannerService) => T) =>
  started(spawnedScannerService, ask);

const PAGE = { height: 2, path: "/pages/1.png", width: 1 };

describe(spawnedScannerService, () => {
  it("asks for the scanners", async () => {
    const { asked, hosts } = await asking((service) => service.devices());
    expect(hosts[0]?.sent).toEqual([{ id: 1, type: "devices" }]);
    const device = { kind: "flatbed", model: "V600", name: "a", vendor: "E" };
    hosts[0]?.answer({ devices: [device], id: 1, type: "devices" });
    expect(await asked).toEqual([device]);
  });

  it("tells a scan's progress until its page comes", async () => {
    const heard: unknown[] = [];
    const { asked, hosts } = await asking((service) =>
      service.scan((percent) => heard.push(percent)),
    );
    hosts[0]?.answer({ percent: 40, scan: 1, type: "progress" });
    hosts[0]?.answer({ percent: 40, scan: 7, type: "progress" });
    hosts[0]?.answer({ percent: null, scan: 1, type: "progress" });
    hosts[0]?.answer({ id: 1, page: PAGE, type: "scanned" });
    expect(await asked.done).toEqual(Scanned.Page(PAGE));
    expect(heard).toEqual([40, undefined]);
  });

  it("tells an empty feeder from a page", async () => {
    const { asked, hosts } = await asking((service) => service.scan(mock()));
    hosts[0]?.answer({ id: 1, type: "feeder_empty" });
    expect(await asked.done).toEqual(Scanned.FeederEmpty());
  });

  it("cancels the scan by its id", async () => {
    const { asked, hosts } = await asking((service) => service.scan(mock()));
    asked.cancel();
    await settled();
    expect(hosts[0]?.sent[1]).toEqual({ id: 2, scan: 1, type: "cancel" });
    hosts[0]?.answer({ id: 2, type: "done" });
    hosts[0]?.answer({ id: 1, type: "canceled" });
    expect(await asked.done).toEqual(Scanned.Canceled());
  });

  it("adds pages from a file, blank ones, and deletes old ones", async () => {
    const { asked, hosts } = await asking((service) =>
      Promise.all([
        service.add("/home/me/a.pdf"),
        service.blank({ dpi: 300, height: 2, width: 1 }),
        service.tidy(["/pages/1.png"]),
      ]),
    );
    expect(hosts[0]?.sent).toEqual([
      { id: 1, path: "/home/me/a.pdf", type: "add" },
      { dpi: 300, height: 2, id: 2, type: "blank", width: 1 },
      { id: 3, keep: ["/pages/1.png"], type: "tidy" },
    ]);
    const pages = [{ dpi: 300, page: PAGE }];
    hosts[0]?.answer({ id: 1, pages, type: "added" });
    hosts[0]?.answer({ id: 2, pages, type: "added" });
    hosts[0]?.answer({ id: 3, type: "done" });
    const [added] = await asked;
    expect(added).toEqual([{ ...PAGE, dpi: 300 }]);
  });

  it("gives the trouble a refusal names", async () => {
    const { asked, hosts } = await asking((service) => service.open("a"));
    hosts[0]?.answer({
      id: 1,
      trouble: "busy",
      type: "refused",
      why: "Device busy",
    });
    const error = await asked.catch((reason: unknown) => reason);
    expect(troubleOf(error)).toBe("busy");
    expect(troubleOf(new Error("The scanner service stopped"))).toBeUndefined();
  });
});
