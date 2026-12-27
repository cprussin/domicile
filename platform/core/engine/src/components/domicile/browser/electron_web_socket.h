// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_SOCKET_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_SOCKET_H_

#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"
#include "services/network/public/mojom/websocket.mojom-forward.h"
#include "url/gurl.h"

namespace net {
class HttpRequestHeaders;
}  // namespace net

namespace domicile {

class ElectronSession;

// What a session's webRequest listeners hear of a page's request, however it
// loads.

// A number for one more request, which it keeps through its redirects, as in
// Electron.
int NextElectronWebRequestId();

// A header's value as JavaScript reads it: bytes that are not UTF-8 become
// the characters with their codes, as fetch's Headers shows them.
std::string ElectronHeaderValue(std::string_view value);

ElectronHeaders ElectronRequestHeadersOf(
    const net::HttpRequestHeaders& headers);

// Opens a WebSocket: content's WebSocketFactory
// (content/public/browser/content_browser_client.h).
using ElectronWebSocketFactory = base::OnceCallback<void(
    const GURL& url,
    std::vector<network::mojom::HttpHeaderPtr> additional_headers,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient>,
    mojo::PendingRemote<network::mojom::WebSocketAuthenticationHandler>,
    mojo::PendingRemote<network::mojom::TrustedHeaderClient>)>;

// Opens an Electron app's page's WebSocket to `url` through its session's
// webRequest listeners, as Electron does: onBeforeRequest,
// onBeforeSendHeaders and onHeadersReceived may each cancel it, the second
// may replace its headers, and the rest hear how it went. As in Electron, a
// redirect does nothing. `window` is the desk window whose page, or whose
// page's worker, opens it, from its frame `frame`, the page's main one when
// `main_frame`. See "Requests" in docs/architecture/ELECTRON-APPS.md.
//
// The listeners see the headers the browser gives the handshake, not those
// the network service adds, and can't change its answer's.
void StartElectronWebSocket(
    base::WeakPtr<ElectronSession> session,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame,
    ElectronWebSocketFactory factory,
    const GURL& url,
    const std::optional<std::string>& user_agent,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page,
    mojo::PendingRemote<network::mojom::TrustedHeaderClient> header_client);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_SOCKET_H_
