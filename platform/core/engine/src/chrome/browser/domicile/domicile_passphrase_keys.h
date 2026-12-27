// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_PASSPHRASE_KEYS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_PASSPHRASE_KEYS_H_

namespace domicile {

// Asks `DeskPassphrase` about every key before aura, an input method or a page
// sees it, and drops the ones it takes. See
// components/domicile/browser/desk_passphrase.h.
//
// Must be called once, on the UI thread, once aura::Env exists
// (ChromeBrowserMainParts::PostBrowserStart), and before anything else that
// adds an event rewriter: they are asked in the order they were added.
void StartPassphraseKeys();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_PASSPHRASE_KEYS_H_
