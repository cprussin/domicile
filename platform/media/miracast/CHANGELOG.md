# @domicile-desktop/miracast

## 0.0.1

### Patch Changes

- da57dcd: A screenshot canceled from a key binding, and a computer without Wi-Fi Direct, no longer log errors.
- b34ed91: `casting(domicile).resume(backend)` lists the casts a page before this one started, and the cast bar item calls it. A `CastBackend` may have `resume`, and the Miracast service answers `Casts`. `engineCast` is one backend per desktop and mode.
- b3c1616: A stopped Miracast cast waits two seconds for the TV to tear it down, not 15.
- b204582: A Miracast cast ends when `domicile-miracast` stops, and its virtual monitor goes with it. TVs on the LAN are found again after Avahi restarts or starts late.
- 1ae438a: A Miracast cast takes the connection of the TV it was started for, and waits for it past any other.
- b3c1616: A Miracast cast repeats a still picture every frame, so its sound doesn't break up and a change shows at once.
