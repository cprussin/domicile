// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/login_page.h"

#include <optional>
#include <string>

#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

LoginPage MailPage() {
  LoginPage page;
  page.url = GURL("https://org-gnome-geary.domicile-app/");
  page.title = "Geary";
  page.username = "Email";
  page.password = "Password";
  page.submit = "Fill in";
  page.style = "body { margin: 0 }";
  return page;
}

TEST(LoginPageTest, ThePageHasEachFieldTheAppAsksFor) {
  const std::string document = LoginPageDocument(MailPage());
  EXPECT_NE(document.find("<title>Geary</title>"), std::string::npos);
  EXPECT_NE(document.find("<span>Email</span><input type=\"text\" "
                          "name=\"username\" autocomplete=\"username\""),
            std::string::npos);
  EXPECT_NE(document.find("<span>Password</span><input type=\"password\" "
                          "name=\"password\" "
                          "autocomplete=\"current-password\">"),
            std::string::npos);
  EXPECT_NE(document.find("<button>Fill in</button>"), std::string::npos);
}

TEST(LoginPageTest, AFieldTheAppLacksIsLeftOut) {
  LoginPage page = MailPage();
  page.username = std::nullopt;
  const std::string document = LoginPageDocument(page);
  EXPECT_EQ(document.find("name=\"username\""), std::string::npos);
  // The first field has the focus.
  EXPECT_NE(document.find("autocomplete=\"current-password\" autofocus>"),
            std::string::npos);
}

TEST(LoginPageTest, NoTextOfAnAppsIsMarkup) {
  LoginPage page = MailPage();
  page.title = "</title><script>";
  page.username = "<b>\"";
  page.submit = "<b>";
  page.style = "</style><script>";
  const std::string document = LoginPageDocument(page);
  EXPECT_EQ(document.find("<script>"), std::string::npos);
  EXPECT_EQ(document.find("<b>"), std::string::npos);
}

TEST(LoginPageTest, ThePageMayRunAndSendNothing) {
  const std::string policy = kLoginPageContentSecurityPolicy;
  EXPECT_NE(policy.find("default-src 'none'"), std::string::npos);
  EXPECT_NE(policy.find("form-action 'none'"), std::string::npos);
  EXPECT_EQ(policy.find("script-src"), std::string::npos);
}

}  // namespace
}  // namespace domicile
