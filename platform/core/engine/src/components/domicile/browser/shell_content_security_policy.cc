// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_content_security_policy.h"

#include <algorithm>
#include <string>
#include <string_view>
#include <vector>

#include "base/logging.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "url/gurl.h"
#include "url/url_constants.h"

namespace domicile {

bool IsShellOrigin(std::string_view origin) {
  // A URL's host may hold characters that end a source or a directive. It may
  // also be an IPv6 address, which a policy can't name.
  const bool plain = std::ranges::all_of(origin, [](char c) {
    return base::IsAsciiAlphaNumeric(c) ||
           std::string_view(".-:/").find(c) != std::string_view::npos;
  });
  if (!plain) {
    return false;
  }
  const GURL url(origin);
  // A policy can't name a host with an empty label either.
  return url.is_valid() && !url.host().ends_with('.') &&
         !url.host().starts_with('.') &&
         url.host().find("..") == std::string_view::npos &&
         (url.SchemeIsHTTPOrHTTPS() || url.SchemeIsWSOrWSS()) &&
         url.GetWithEmptyPath().spec() == base::StrCat({origin, "/"});
}

std::string ShellContentSecurityPolicy(
    const std::vector<std::string>& origins) {
  std::string named;
  for (const std::string& origin : origins) {
    if (IsShellOrigin(origin)) {
      base::StrAppend(&named, {" ", origin});
    } else {
      LOG(ERROR) << "domicile: the shell names \"" << origin
                 << "\", which is not an origin, so it may not load from it.";
    }
  }
  return base::StrCat({
      // Whatever has no line of its own loads nothing.
      "default-src 'none'; "
      // Only scripts from the shell root run, so markup the shell renders
      // from a notification body, window title or file name cannot run with
      // the desktop. WebAssembly may compile: only a script from the shell
      // root can ask for it, so shells written in Rust and other wasm
      // languages run.
      "script-src 'self' 'wasm-unsafe-eval'; "
      "worker-src 'self'; "
      // `domicile:` is the user's home, beside the shell's own files. The
      // loader refuses the shell every other domicile:// host.
      "connect-src 'self' data: blob: domicile:",
      named,
      "; font-src 'self' data: blob: domicile:",
      named,
      "; frame-src 'self' blob: domicile:",
      named,
      "; img-src 'self' data: blob: domicile:",
      named,
      "; media-src 'self' data: blob: domicile:",
      named,
      // Shells inline their CSS.
      "; style-src 'self' 'unsafe-inline'",
      named,
      "; base-uri 'self'; form-action 'self'",
  });
}

std::string ShellConnectionAllowlist(const std::vector<std::string>& origins) {
  std::string named;
  for (const std::string& origin : origins) {
    // Needs no escaping: an IsShellOrigin has no quote and no URL pattern.
    if (IsShellOrigin(origin)) {
      // The network service looks a WebSocket up by its http(s) address.
      std::string address = origin;
      if (address.starts_with("ws")) {
        address.replace(0, 2, "http");
      }
      base::StrAppend(&named, {" \"", address, "\""});
    }
  }
  // The Content-Security-Policy checks each address a named origin redirects
  // to, so the list need not refuse them all. It blocks WebRTC by default.
  // The user's home is a site of its own, which a frame may show.
  return base::StrCat({"(response-origin \"domicile://home\"", named,
                       ");redirects=allow"});
}

}  // namespace domicile
