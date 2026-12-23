// An idle inhibitor from the Inhibit portal, the way an application takes one.
//
// The shell has no Wayland surface for `zwp_idle_inhibit_manager_v1`. The
// portal's idle flag needs none, and xdg-desktop-portal closes a request when
// its caller leaves the bus. The compositor gives each page its own bus
// connection, so a shell reload lets go of the inhibitor. See docs/IDLE.md.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { Bus, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { z } from "zod";

/** The portal's flag for holding off the idle timer. */
const IDLE = 8;

const PORTAL = "org.freedesktop.portal.Desktop";

/** The D-Bus errors for a request, or a portal, that is not there. */
const GONE = ["UnknownMethod", "UnknownObject", "ServiceUnknown"].map(
  (name) => `org.freedesktop.DBus.Error.${name}`,
);

/**
 * Lets go of a held inhibitor. One already gone, as a restart of the portal
 * or the compositor leaves it, counts as released.
 */
export type Release = () => Promise<Result<"released", SystemError>>;

/**
 * Holds an idle inhibitor, and resolves with what lets go of it. `reason` is
 * what the portal is told it is for.
 */
export const inhibitIdle = async (
  bus: Pick<Dbus, "call">,
  reason: string,
): Promise<Result<Release, SystemError>> => {
  const held = await bus.call({
    body: ["", IDLE, { reason: { signature: "s", value: reason } }],
    bus: Bus.Session,
    destination: PORTAL,
    interface: "org.freedesktop.portal.Inhibit",
    member: "Inhibit",
    path: "/org/freedesktop/portal/desktop",
    signature: "sua{sv}",
  });
  return held.map(({ body }) => releaseOf(bus, handleSchema.parse(body)[0]));
};

const handleSchema = z.tuple([z.string()]);

const releaseOf =
  (bus: Pick<Dbus, "call">, handle: string): Release =>
  async () =>
    (
      await bus.call({
        bus: Bus.Session,
        destination: PORTAL,
        interface: "org.freedesktop.portal.Request",
        member: "Close",
        path: handle,
      })
    ).match({
      Err: (error) =>
        isGone(error)
          ? Ok<"released", SystemError>("released")
          : Err<"released", SystemError>(error),
      Ok: () => Ok<"released", SystemError>("released"),
    });

/** Whether closing a request failed because it no longer exists. */
const isGone = ({ kind, message }: SystemError): boolean =>
  kind === SystemErrorKind.CompositorGone ||
  (kind === SystemErrorKind.Dbus &&
    GONE.some((name) => message.startsWith(name)));
