// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_CONTENT_SECURITY_POLICY_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_CONTENT_SECURITY_POLICY_H_

#include <string>
#include <string_view>
#include <vector>

namespace domicile {

// Whether `origin` is one a shell may name: an http, https, ws or wss scheme,
// a host and maybe a port, as a URL serializes them, and nothing else. A
// wildcard, a path or a second directive is not one.
bool IsShellOrigin(std::string_view origin);

// The Content-Security-Policy the shell's document and files are served with.
// The shell loads from its own files, the user's home and `origins`, which
// its package.json names. `origins` never adds to where scripts come from.
// Skips, and logs, an origin that is not an IsShellOrigin.
// See docs/SHELL-PACKAGING.md#network.
std::string ShellContentSecurityPolicy(const std::vector<std::string>& origins);

// The Connection-Allowlist the same responses carry: the shell's own origin,
// the user's home and those of `origins` the policy above takes, a WebSocket's
// by its http(s) address, which is what the network service looks up. It covers
// what a Content-Security-Policy does not: connections opened ahead of a load,
// as by `<link rel=preconnect>` or a link being pressed, and WebRTC.
std::string ShellConnectionAllowlist(const std::vector<std::string>& origins);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_CONTENT_SECURITY_POLICY_H_
