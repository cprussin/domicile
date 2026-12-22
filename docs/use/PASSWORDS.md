# Passwords

Fill in logins from your password manager's Chrome extension, in web pages and
in apps.

## Fill in a login

Click a login field and press Meta+P.

- **One login matches:** it's filled in right away. Check it, then sign in.
- **Several match, or none:** a panel opens. Pick one from your password
  manager's menu, or type it, and choose **Fill in**.
- **Your password manager is locked:** unlock it from the panel.

Press Escape or Meta+P to close the panel.

It works in browser windows, and in GTK, Qt and Electron apps. Apps that don't
share their form with the desktop say "No login fields here".

## Save a login for an app

An app has no web address, so its logins are saved under one of its own:

- When the panel opens, its address is the app's id with hyphens, such as
  `https://org-gnome-geary.domicile-app/`.
- Add a login there from your password manager's menu, or add that address to
  a login you have.
- An app that shows a real site's sign-in page, as many Electron apps do, uses
  your login for that site.

## Set up a password manager

Add its extension from the Chrome Web Store, as in
[Extensions](BROWSER.md#extensions).

| Password manager | What Meta+P does |
|---|---|
| Bitwarden | Fills one match right away. Needs its badge counter on, as it is by default. |
| KeePassXC | Always opens the panel in an app. |
| Others | Opens the panel in an app. Their own keys work in browser windows. |

KeePassXC's extension also needs to find KeePassXC. In KeePassXC's settings,
turn on **Browser Integration** for Chromium, then run:

```sh
mkdir -p ~/.local/state/domicile/profile/NativeMessagingHosts
cp ~/.config/chromium/NativeMessagingHosts/org.keepassxc.keepassxc_browser.json \
  ~/.local/state/domicile/profile/NativeMessagingHosts/
```

Then start the desktop again.
