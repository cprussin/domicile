# @domicile-desktop/config

## 0.0.1

### Patch Changes

- 3415e55: The default `browser.scriptlet_resources` is `ublock-origin-resources-1.77.4`, uBlock Origin 1.77.4's scriptlets with those that need a trusted list kept, carrying `permission` `1`.
- 9dbdd36: A laptop panel turned off with `domicile configure-display eDP-1 disable` or `domicile sleep-displays eDP-1` lights again when it is the only monitor left: at once after `disable`, and on the next input after `sleep-displays`.
- 8fa0909: A display profile can name a virtual monitor (`virtual-<n>`) to place it, so a headless desk of virtual monitors is laid out like real monitors. `domicile configure-display` finds virtual monitors too.
- 2a89fb2: Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
