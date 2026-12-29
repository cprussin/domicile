// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_REQUEST_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_REQUEST_H_

#include <cstdint>
#include <map>
#include <optional>
#include <string>

#include "base/functional/callback.h"
#include "base/memory/ref_counted.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/url_loader.mojom-forward.h"
#include "services/network/public/mojom/url_loader_factory.mojom-forward.h"

namespace net {
class IPEndPoint;
}  // namespace net

namespace network {
struct ResourceRequest;
}  // namespace network

namespace domicile {

class ElectronSession;
class ElectronWebRequestLoader;

// The network service's questions about the headers of one page's requests,
// cookies and CORS headers included, which only a trusted process may see or
// change. Without them an app could not answer a page's CORS check, as
// Electron's onHeadersReceived does.
//
// Kept by the page's loader factory and by each of its requests, so that it
// outlives a factory the page let go of.
class ElectronRequestHeaders final
    : public base::RefCounted<ElectronRequestHeaders>,
      public network::mojom::TrustedURLLoaderHeaderClient {
 public:
  // `session_now` is the app's session as a CORS preflight starts, and
  // `window`, `frame` and `main_frame` as StartElectronWebRequest's.
  ElectronRequestHeaders(
      mojo::PendingReceiver<network::mojom::TrustedURLLoaderHeaderClient>
          receiver,
      base::RepeatingCallback<base::WeakPtr<ElectronSession>()> session_now,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame);

  ElectronRequestHeaders(const ElectronRequestHeaders&) = delete;
  ElectronRequestHeaders& operator=(const ElectronRequestHeaders&) = delete;

  // Gives `loader` the questions about request `request_id`, until it goes.
  void Add(int32_t request_id, base::WeakPtr<ElectronWebRequestLoader> loader);
  void Remove(int32_t request_id, const ElectronWebRequestLoader& loader);

  // network::mojom::TrustedURLLoaderHeaderClient:
  void OnLoaderCreated(
      int32_t request_id,
      mojo::PendingReceiver<network::mojom::TrustedHeaderClient> receiver)
      override;
  void OnLoaderForCorsPreflightCreated(
      const network::ResourceRequest& request,
      mojo::PendingReceiver<network::mojom::TrustedHeaderClient> receiver)
      override;
  void OnLoaderFailedWithRemoteEndpoint(
      int32_t request_id,
      const net::IPEndPoint& remote_endpoint) override;

 private:
  friend class base::RefCounted<ElectronRequestHeaders>;
  ~ElectronRequestHeaders() override;

  mojo::Receiver<network::mojom::TrustedURLLoaderHeaderClient> receiver_;
  const base::RepeatingCallback<base::WeakPtr<ElectronSession>()> session_now_;
  const std::optional<std::string> window_;
  const ElectronFrame frame_;
  const bool main_frame_;
  std::map<int32_t, base::WeakPtr<ElectronWebRequestLoader>> loaders_;
};

// How a page asked for a request to load: what its loader factory was given
// beside the request.
struct ElectronNetworkLoad {
  // A clone of the page's network loader, which the request loads through.
  mojo::PendingRemote<network::mojom::URLLoaderFactory> network;
  // With them the listeners see and change the headers as the network sends
  // and gets them. As in Electron, a request without them, a download, or one
  // numbered 0, shows only what the page sent and may read.
  scoped_refptr<ElectronRequestHeaders> headers;
  int32_t request_id = 0;
  uint32_t options = 0;
  mojo::PendingReceiver<network::mojom::URLLoader> loader;
  mojo::PendingRemote<network::mojom::URLLoaderClient> client;
  net::MutableNetworkTrafficAnnotationTag traffic_annotation;
};

// Starts `request`, an Electron app window's page's network load, through
// its session's webRequest listeners (session.webRequest), as Electron
// does: onBeforeRequest may cancel or redirect it, onBeforeSendHeaders may
// replace its headers, onHeadersReceived may cancel it or replace the
// response's headers, which may redirect it, and the rest hear how it went.
// `window` is the desk window whose page made it, when one did, from its frame
// `frame`, the page's main one when `main_frame`. See "Requests" in
// docs/architecture/ELECTRON-APPS.md.
void StartElectronWebRequest(base::WeakPtr<ElectronSession> session,
                             std::optional<std::string> window,
                             ElectronFrame frame,
                             bool main_frame,
                             const network::ResourceRequest& request,
                             ElectronNetworkLoad load);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_WEB_REQUEST_H_
