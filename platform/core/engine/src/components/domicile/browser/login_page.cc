// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/login_page.h"

#include "base/base64.h"
#include "base/strings/escape.h"
#include "base/strings/strcat.h"

namespace domicile {

namespace {

// A labeled input, whose `attributes` are Domicile's own, or nothing for a
// field the form lacks.
std::string Field(const std::optional<std::string>& label,
                  std::string_view attributes) {
  return label.has_value()
             ? base::StrCat({"<label><span>", base::EscapeForHTML(*label),
                             "</span><input ", attributes, "></label>\n"})
             : std::string();
}

}  // namespace

LoginPage::LoginPage() = default;
LoginPage::LoginPage(const LoginPage&) = default;
LoginPage& LoginPage::operator=(const LoginPage&) = default;
LoginPage::~LoginPage() = default;

// The first field takes the focus, where a password manager opens its menu.
std::string LoginPageDocument(const LoginPage& page) {
  return base::StrCat(
      {"<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n<title>",
       base::EscapeForHTML(page.title),
       "</title>\n<link rel=\"icon\" href=\"data:,\">\n"
       "<link rel=\"stylesheet\" href=\"data:text/css;charset=utf-8;base64,",
       base::Base64Encode(page.style), "\">\n</head>\n<body>\n<form>\n",
       Field(page.username,
             "type=\"text\" name=\"username\" autocomplete=\"username\" "
             "spellcheck=\"false\" autofocus"),
       Field(page.password,
             base::StrCat({"type=\"password\" name=\"password\" "
                           "autocomplete=\"current-password\"",
                           page.username.has_value() ? "" : " autofocus"})),
       "<button>", base::EscapeForHTML(page.submit),
       "</button>\n</form>\n</body>\n</html>\n"});
}

std::u16string NextLoginScript() {
  return u"new Promise((resolve) => {"
         u"const fields = [...document.querySelectorAll('input')];"
         u"const value = (name) =>"
         u" fields.find((field) => field.name === name)?.value ?? '';"
         u"const settle = () => {"
         u"if (fields.some((field) => field.value !== '')) {"
         u"resolve({ username: value('username'),"
         u" password: value('password') }); }"
         u"};"
         // Each change calls off the settling the one before it began.
         u"let changes = 0;"
         u"let typing = false;"
         u"const changed = (event) => {"
         u"const change = ++changes;"
         // Text put in with no key held is a password manager's. It makes none
         // of the other edits, such as a delete, an undo or a drop.
         u"const typed = event.isTrusted &&"
         u" (typing || (event.inputType ?? 'insertText') !== 'insertText');"
         u"if (!typed) {"
         u"const filled = fields.every((field) => field.value !== '');"
         u"scheduler.postTask(() => {"
         u"if (change === changes) { settle(); }"
         u"}, { delay: filled ? 150 : 1000 });"
         u"}"
         u"};"
         u"document.addEventListener('input', changed, true);"
         // Leaving a field fires a trusted one for the inputs already heard.
         u"document.addEventListener('change', (event) => {"
         u"if (!event.isTrusted) { changed(event); }"
         u"}, true);"
         u"document.addEventListener('keydown', (event) => {"
         u"if (!event.isTrusted) { return; }"
         u"typing = !event.ctrlKey && !event.altKey && !event.metaKey;"
         u"}, true);"
         // Enter in a field, too. There is nowhere to submit it to.
         u"document.addEventListener('submit', (event) => {"
         u"event.preventDefault();"
         u"settle();"
         u"}, true);"
         u"document.addEventListener('keyup', () => { typing = false; }, true);"
         // An extension's content script may have filled the form already: it
         // runs as the page's DOM loads, and this a moment after.
         u"if (fields.some((field) => field.value !== '')) {"
         u"changed(new Event('change'));"
         u"}"
         u"})";
}

}  // namespace domicile
