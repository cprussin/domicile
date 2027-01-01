# @domicile-desktop/miracast

## 0.0.1

### Patch Changes

- b204582: A Miracast cast ends when `domicile-miracast` stops, and its virtual monitor goes with it. TVs on the LAN are found again after Avahi restarts or starts late.
- 0411585: A stopped Miracast cast ends about two seconds later even when the TV sends an unfinished message or stops reading, and the TV has 15 seconds to send a message rather than for each part of it.
- b34ed91: `casting(domicile).resume(backend)` lists the casts a page before this one started, and the cast bar item calls it. A `CastBackend` may have `resume`, and the Miracast service answers `Casts`. `engineCast` is one backend per desktop and mode.
- b3c1616: A Miracast cast repeats a still picture every frame, so its sound doesn't break up and a change shows at once.
- b3c1616: A stopped Miracast cast waits two seconds for the TV to tear it down, not 15.
- 1ae438a: A Miracast cast takes the connection of the TV it was started for, and waits for it past any other.
- 7534f1c: Only the desktop's own shell can start a cast to a Miracast TV, so the TV is always one you picked there. Another program asking the service directly is refused.
- da57dcd: A screenshot canceled from a key binding, and a computer without Wi-Fi Direct, no longer log errors.
