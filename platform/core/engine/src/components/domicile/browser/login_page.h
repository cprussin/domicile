// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_H_
#define COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_H_

#include <optional>
#include <string>

#include "url/gurl.h"

namespace domicile {

// A page of Domicile's own with a copy of an app's login form, which the
// user's password manager fills as it does any site's. The browser serves it
// at an address of the shell's choosing, by which the password manager picks
// logins, and nothing goes over the network. See login_page_interceptor.h.
struct LoginPage {
  LoginPage();
  LoginPage(const LoginPage&);
  LoginPage& operator=(const LoginPage&);
  ~LoginPage();

  // Where it is served.
  GURL url;
  // Its title: the app's name.
  std::string title;
  // Each field's label. A field with none is left out.
  std::optional<std::string> username;
  std::optional<std::string> password;
  // The label of the button that submits it.
  std::string submit;
  // The shell's CSS for it.
  std::string style;
};

// `page`'s HTML. It runs no script and loads nothing: `style` is a data: URL
// in it, so no CSS can end its element.
std::string LoginPageDocument(const LoginPage& page);

// The Content-Security-Policy it is served with, which allows no script,
// request or form submission. An extension's own scripts and frames are not
// held to it.
inline constexpr char kLoginPageContentSecurityPolicy[] =
    "default-src 'none'; style-src data:; img-src data:; form-action 'none'; "
    "base-uri 'none'; frame-ancestors 'none'";

// The script that answers {username, password}, what the page's fields hold,
// once a password manager has filled them, or the user has typed in them and
// submits the form. A promise until then, which mojom::PageLogin awaits. It
// runs in Chrome's internal isolated world.
//
// A password manager's events are not trusted ones, or are text put in with no
// key held, which is how a fill is told from the user's edits. A fill counts
// once nothing has changed for a moment: a short one with every field filled,
// a longer one for a login that has only a password.
// `tests/test-the-login-form-waits-out-typing.sh` runs it.
std::u16string NextLoginScript();

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_LOGIN_PAGE_H_
