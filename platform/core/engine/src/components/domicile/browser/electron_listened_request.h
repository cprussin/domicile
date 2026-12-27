// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_LISTENED_REQUEST_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_LISTENED_REQUEST_H_

#include <optional>
#include <string>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "net/http/http_request_headers.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/url_response_head.mojom.h"

namespace net {
class HttpResponseHeaders;
class IPEndPoint;
class SSLInfo;
}  // namespace net

namespace domicile {

// A request of an Electron app's page walked through its session's webRequest
// listeners, however it loads, and what the network asks about its headers.
// Owns itself.
class ElectronListenedRequest : public network::mojom::TrustedHeaderClient {
 public:
  ElectronListenedRequest(const ElectronListenedRequest&) = delete;
  ElectronListenedRequest& operator=(const ElectronListenedRequest&) = delete;

  // network::mojom::TrustedHeaderClient:
  void OnBeforeSendHeaders(const GURL& request_url,
                           const net::HttpRequestHeaders& headers,
                           OnBeforeSendHeadersCallback callback) override;
  void OnHeadersReceived(const std::string& headers,
                         const net::IPEndPoint& remote_endpoint,
                         const std::optional<net::SSLInfo>& ssl_info,
                         OnHeadersReceivedCallback callback) override;

 protected:
  // `window` is the desk window whose page made it, when one did, from
  // its frame `frame`, the page's main one when `main_frame`, and
  // `resource_type` Electron's name for what it loads.
  ElectronListenedRequest(base::WeakPtr<ElectronSession> session,
                          std::optional<std::string> window,
                          ElectronFrame frame,
                          bool main_frame,
                          std::string resource_type,
                          const network::ResourceRequest& request);
  ~ElectronListenedRequest() override;

  // Ends the request with `error`, and deletes this.
  virtual void Fail(int error) = 0;

  // Whether the network waits for the app's word on headers.
  bool NetworkWaits() const { return send_ || receive_; }

  // The network has the listener's word on the response's headers.
  virtual void Received() {}

  ElectronWebRequestDetails Details() const;

  // Asks the session's listener for `event`, or goes straight on when there
  // is none, to `next` unless it cancels. Once this has gone, `next` never
  // runs.
  void Ask(ElectronWebRequestEvent event,
           ElectronWebRequestDetails details,
           ElectronWebRequestAnswered next);
  void Tell(ElectronWebRequestEvent event, ElectronWebRequestDetails details);
  void TellFailed(int error);
  // onBeforeSendHeaders and onSendHeaders, about `sending_`, then `next`.
  void AskAboutSending(base::OnceClosure next);

  // `headers` as an answer to onHeadersReceived changes them, or null when it
  // doesn't.
  static scoped_refptr<net::HttpResponseHeaders> ChangedHeaders(
      const net::HttpResponseHeaders& headers,
      const ElectronWebRequestAnswer& answer);

 private:
  void AboutToSend(base::OnceClosure next, ElectronWebRequestAnswer answer);
  void Send();
  void Receive(scoped_refptr<net::HttpResponseHeaders> headers,
               ElectronWebRequestAnswer answer);

  const base::WeakPtr<ElectronSession> session_;
  const std::optional<std::string> window_;
  const ElectronFrame frame_;
  const bool main_frame_;
  const std::string resource_type_;
  // Kept through its redirects, as in Electron.
  const int id_;

  // What the network waits for.
  OnBeforeSendHeadersCallback send_;
  OnHeadersReceivedCallback receive_;

 protected:
  network::ResourceRequest request_;
  // The request's headers as they are about to be sent.
  net::HttpRequestHeaders sending_;
  // The response, once its headers are here.
  network::mojom::URLResponseHeadPtr response_;
  // The network's questions about the headers. Goes before what they wait
  // for, which may not be dropped while it still can answer.
  mojo::Receiver<network::mojom::TrustedHeaderClient> network_headers_{this};

 private:
  base::WeakPtrFactory<ElectronListenedRequest> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_LISTENED_REQUEST_H_
