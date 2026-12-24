// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_DEBUG_PIPE_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_DEBUG_PIPE_H_

#include <memory>

#include "components/domicile/browser/command_protocol.h"

namespace net {
class StreamSocket;
}  // namespace net

namespace domicile {

// Carries out the command protocol's `debug_pipe`: `connection` carries Chrome
// DevTools Protocol messages both ways, one JSON object a line, until either
// end closes it. Sessions are flat: each page the script reaches is attached
// with Target.setAutoAttach.
//
// Reaches every browser window's page and the workers and frames in it, and
// the shell's page when `pipe` says so. Never a private window, a DevTools
// front end or an extension's page. components/domicile/browser/
// debug_pipe_rules.h says which methods go through, and nothing does while the
// desk is locked.
//
// Must be called on the IO thread.
void ServeDebugPipe(std::unique_ptr<net::StreamSocket> connection,
                    const DebugPipe& pipe);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_DEBUG_PIPE_H_
