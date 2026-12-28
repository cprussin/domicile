// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYWORDS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYWORDS_H_

namespace domicile {

// Has guests ask here for their extensions' address bar keywords
// (chrome.omnibox), and hand them what the user types after one. Chrome's own
// router sends it, so an extension hears what it would from Chrome's address
// bar.
void UseChromeForGuestExtensionKeywords();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYWORDS_H_
