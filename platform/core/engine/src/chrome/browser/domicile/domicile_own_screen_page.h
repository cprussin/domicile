// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_

#include <string_view>

#include "base/values.h"

namespace content {
class WebContents;
}  // namespace content

class GURL;

namespace domicile {

// What the page of Domicile's own screen says to the browser.
class OwnScreenPageListener {
 public:
  // The page runs, and can be asked a question.
  virtual void PageReady() = 0;
  // The page drew the question.
  virtual void PageDrewQuestion() = 0;
  // The user answered. See `OwnScreenQuestion::Read`.
  virtual void PageAnswered(const base::ListValue& answer) = 0;
  // The page wants something of the user's folders. See `AnswerFolders`.
  virtual void PageAskedFolders(int id, base::DictValue ask) = 0;

 protected:
  virtual ~OwnScreenPageListener() = default;
};

// Registers the page, `chrome://domicile-own-screen/`, whose files are in the
// directory --domicile-own-screen-root names. A chrome:// page is in a process
// no other page shares, and neither a shell nor a <webview> can open or embed
// it. One opened any other way than by the screen hears no question.
void RegisterOwnScreenPage();

// Where the page is.
GURL OwnScreenPageUrl();

// Loads the page in `contents`, which tells `listener`. Both must outlive the
// page.
void LoadOwnScreenPage(content::WebContents& contents,
                       OwnScreenPageListener& listener);

// Calls the page's function `ask` with `question`. See `OwnScreenQuestion`.
void AskOwnScreenPage(content::WebContents& contents,
                      std::string_view ask,
                      const base::DictValue& question);

// Gives the page the reply to what it asked of the user's folders as `id`.
void TellOwnScreenPageFolders(content::WebContents& contents,
                              int id,
                              const base::DictValue& reply);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_PAGE_H_
