// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_LOADER_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_LOADER_H_

#include <optional>
#include <string>

#include "content/public/browser/content_browser_client.h"
#include "content/public/browser/frame_tree_node_id.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "services/network/public/mojom/network_context.mojom-forward.h"
#include "services/network/public/mojom/url_loader_factory.mojom-forward.h"
#include "services/network/public/mojom/websocket.mojom-forward.h"
#include "url/gurl.h"

namespace content {
class RenderFrameHost;
class StoragePartition;
class WebContents;
}  // namespace content

namespace network {
class URLLoaderFactoryBuilder;
}  // namespace network

namespace domicile {

struct ElectronLoadOptions;
struct GuestLoadOptions;

// An Electron app window's page loads the schemes its session handles from
// the app (protocol.handle), as components/domicile/browser/electron_app.h
// describes. ChromeContentBrowserClient calls these; each does nothing for
// any other page. See "Requests" in docs/architecture/ELECTRON-APPS.md.

// The loader for a navigation to `scheme` in frame `frame`, when its page's
// session handles that scheme and the network does not carry it. Otherwise
// an unbound remote.
mojo::PendingRemote<network::mojom::URLLoaderFactory>
ElectronNavigationLoaderFactory(const std::string& scheme,
                                content::FrameTreeNodeId frame);

// Adds loaders for the schemes, besides http and https, that the session of
// frame `render_frame_id`'s page handles. Its file: loader replaces
// content's, which reads any file: the app decides what file: serves, as
// in Electron. Only a document of file: origin, or any in a page without
// webSecurity, gets it.
//
// With no such frame, the loads are a worker's, of the session of a page in its
// renderer process, or else of one whose storage that process has.
void AddElectronSubresourceLoaderFactories(
    int render_process_id,
    int render_frame_id,
    content::ContentBrowserClient::NonNetworkURLLoaderFactoryMap* factories);

// The same for a worker of the session whose storage `storage` is: for its own
// script, which the browser loads, and for what it loads itself. As in
// Electron, any worker loads the app's own schemes, and only a file:
// document's loads file:.
void AddElectronWorkerLoaderFactories(
    content::StoragePartition& storage,
    content::ContentBrowserClient::NonNetworkURLLoaderFactoryMap* factories);

// Puts the app in front of `frame`'s network loads: an http or https
// request its session handles goes to the app, and any other to the
// network as before.
//
// A shared or a service worker's loads have no `frame`: its session is that of
// a page in renderer process `render_process_id`, or else one whose storage
// that process has.
//
// Without `is_for_network_service` it stands in front of a loader of another
// scheme, such as one of the above, and leaves file: to that one. The network's
// serves file: only to a page without webSecurity.
//
// Binds `header_client`, WillCreateURLLoaderFactory's, when there is one: the
// network then asks the app's webRequest listeners about its loads' headers.
void ProxyElectronNetworkLoads(
    content::RenderFrameHost* frame,
    int render_process_id,
    bool is_for_network_service,
    network::URLLoaderFactoryBuilder& builder,
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client);

// The same for loads of a worker in `storage`, when that is an app's
// session's. A service worker's script, first fetched or checked for an
// update, has no process either.
void ProxyElectronWorkerLoads(
    content::StoragePartition& storage,
    network::URLLoaderFactoryBuilder& builder,
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client);

// Whether a WebSocket of `frame`, or of a dedicated worker it started, meets
// its session's webRequest listeners: OpenElectronWebSocket then opens it.
// `frame` is null for a shared or a service worker's, which none meets, as in
// Electron.
bool ListensForElectronWebSockets(content::RenderFrameHost* frame);
void OpenElectronWebSocket(
    content::RenderFrameHost& frame,
    content::ContentBrowserClient::WebSocketFactory factory,
    const GURL& url,
    const std::optional<std::string>& user_agent,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page,
    mojo::PendingRemote<network::mojom::TrustedHeaderClient> header_client);

// Whether `guest`, an Electron app window's page, may load `url`, whose
// scheme content keeps out of guests: its session handles the scheme.
bool MayElectronPageLoad(content::WebContents* guest, const GURL& url);

// What an app's page navigates with for `load`, its loadURL options.
GuestLoadOptions ElectronGuestLoad(const ElectronLoadOptions& load);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_LOADER_H_
