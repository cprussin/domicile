// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_content_security_policy.h"

#include <string>

#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::HasSubstr;

TEST(ShellContentSecurityPolicyTest, LoadsFromTheShellAndTheHomeAlone) {
  EXPECT_EQ(ShellContentSecurityPolicy({}),
            "default-src 'none'; "
            "script-src 'self' 'wasm-unsafe-eval'; "
            "worker-src 'self'; "
            "connect-src 'self' data: blob: domicile:; "
            "font-src 'self' data: blob: domicile:; "
            "frame-src 'self' blob: domicile:; "
            "img-src 'self' data: blob: domicile:; "
            "media-src 'self' data: blob: domicile:; "
            "style-src 'self' 'unsafe-inline'; "
            "base-uri 'self'; form-action 'self'");
}

TEST(ShellContentSecurityPolicyTest, LoadsFromTheOriginsTheShellNames) {
  const std::string policy = ShellContentSecurityPolicy(
      {"https://api.example.com", "wss://live.example.com:8443"});
  EXPECT_THAT(policy,
              HasSubstr("connect-src 'self' data: blob: domicile: "
                        "https://api.example.com wss://live.example.com:8443;"));
  EXPECT_THAT(policy, HasSubstr("style-src 'self' 'unsafe-inline' "
                                "https://api.example.com"));
}

TEST(ShellContentSecurityPolicyTest, NeverRunsScriptsFromANamedOrigin) {
  const std::string policy =
      ShellContentSecurityPolicy({"https://cdn.example.com"});
  EXPECT_THAT(policy, HasSubstr("script-src 'self' 'wasm-unsafe-eval'; "
                                "worker-src 'self'; "));
}

TEST(ShellContentSecurityPolicyTest, SkipsWhatIsNotAnOrigin) {
  EXPECT_EQ(ShellContentSecurityPolicy({"*", "https://a.test; script-src *"}),
            ShellContentSecurityPolicy({}));
}

TEST(ShellConnectionAllowlistTest, NamesTheShellTheHomeAndItsOrigins) {
  EXPECT_EQ(ShellConnectionAllowlist({}),
            "(response-origin \"domicile://home\");redirects=allow");
  EXPECT_EQ(ShellConnectionAllowlist(
                {"https://api.example.com", "wss://live.example.com:8443"}),
            "(response-origin \"domicile://home\" \"https://api.example.com\" "
            "\"https://live.example.com:8443\");redirects=allow");
}

TEST(ShellConnectionAllowlistTest, ListsAWebSocketByItsHttpAddress) {
  EXPECT_EQ(ShellConnectionAllowlist({"ws://127.0.0.1:8123"}),
            "(response-origin \"domicile://home\" \"http://127.0.0.1:8123\");"
            "redirects=allow");
}

TEST(ShellConnectionAllowlistTest, SkipsWhatIsNotAnOrigin) {
  EXPECT_EQ(ShellConnectionAllowlist(
                {"*", "https://*.a.test", "https://a.test\");webrtc=allow"}),
            ShellConnectionAllowlist({}));
}

TEST(ShellContentSecurityPolicyTest, TakesOnlyAWholeOrigin) {
  EXPECT_TRUE(IsShellOrigin("https://api.example.com"));
  EXPECT_TRUE(IsShellOrigin("http://127.0.0.1:8123"));

  for (const char* refused :
       {"", "*", "https:", "https://", "https://*", "https://*.example.com",
        "api.example.com", "https://api.example.com/",
        "https://api.example.com/v1", "https://api.example.com?q",
        "https://user@api.example.com", "https://API.example.com",
        "https://api.example.com:443", "https://a.test https://b.test",
        "https://a.test;script-src", "https://a.test,https://b.test",
        "'unsafe-eval'", "data:", "file:///etc/passwd",
        "domicile://app-1", "ws://[::1]:8123", "http://127.1",
        "https://a..b", "https://a.test.", "https://a.test\r\nX: y"}) {
    EXPECT_FALSE(IsShellOrigin(refused)) << refused;
  }
}

}  // namespace
}  // namespace domicile
