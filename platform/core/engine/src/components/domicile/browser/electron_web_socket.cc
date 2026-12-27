// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_web_socket.h"

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_listened_request.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "mojo/public/cpp/system/data_pipe.h"
#include "net/base/net_errors.h"
#include "net/http/http_request_headers.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/websocket.mojom.h"
#include "url/gurl.h"

namespace domicile {
namespace {

using Event = ElectronWebRequestEvent;

// The response code of a handshake that failed with none.
constexpr int kNoResponseCode = -1;

network::ResourceRequest HandshakeOf(
    const GURL& url,
    const std::optional<std::string>& user_agent) {
  network::ResourceRequest request;
  request.url = url;
  if (user_agent.has_value()) {
    request.headers.SetHeader(net::HttpRequestHeaders::kUserAgent, *user_agent);
  }
  return request;
}

// One WebSocket of an Electron app's page. Goes once the page has its socket or
// its failure, or stops waiting.
class ElectronWebSocket final
    : public ElectronListenedRequest,
      public network::mojom::WebSocketHandshakeClient {
 public:
  ElectronWebSocket(
      base::WeakPtr<ElectronSession> session,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame,
      ElectronWebSocketFactory factory,
      const GURL& url,
      const std::optional<std::string>& user_agent,
      mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page)
      : ElectronListenedRequest(std::move(session),
                                std::move(window),
                                frame,
                                main_frame,
                                "webSocket",
                                HandshakeOf(url, user_agent)),
        factory_(std::move(factory)),
        page_(std::move(page)) {
    page_.set_disconnect_handler(base::BindOnce(
        &ElectronWebSocket::Fail, base::Unretained(this), net::ERR_ABORTED));
  }

  void Start() {
    Ask(Event::kBeforeRequest, Details(),
        base::BindOnce(&ElectronWebSocket::Connect, base::Unretained(this)));
  }

  // network::mojom::WebSocketHandshakeClient:
  void OnOpeningHandshakeStarted(
      network::mojom::WebSocketHandshakeRequestPtr request) override {
    page_->OnOpeningHandshakeStarted(std::move(request));
  }
  void OnFailure(const std::string& message,
                 int net_error,
                 int response_code) override {
    FailWith(message, net_error, response_code);
  }
  void OnConnectionEstablished(
      mojo::PendingRemote<network::mojom::WebSocket> socket,
      mojo::PendingReceiver<network::mojom::WebSocketClient> client_receiver,
      network::mojom::WebSocketHandshakeResponsePtr response,
      mojo::ScopedDataPipeConsumerHandle readable,
      mojo::ScopedDataPipeProducerHandle writable) override {
    Tell(Event::kCompleted, Details());
    page_->OnConnectionEstablished(
        std::move(socket), std::move(client_receiver), std::move(response),
        std::move(readable), std::move(writable));
    delete this;
  }

 private:
  ~ElectronWebSocket() override = default;

  // Starts the handshake, whose headers the network then asks about.
  void Connect(ElectronWebRequestAnswer) {
    std::vector<network::mojom::HttpHeaderPtr> additional_headers;
    for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
         request_.headers.GetHeaderVector()) {
      additional_headers.push_back(
          network::mojom::HttpHeader::New(header.key, header.value));
    }
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> network =
        network_.BindNewPipeAndPassRemote();
    // The network says why a handshake failed, OnFailure, before it lets go;
    // one that lets go without a word is a page or a network service that
    // went.
    network_.set_disconnect_handler(base::BindOnce(
        &ElectronWebSocket::Fail, base::Unretained(this), net::ERR_FAILED));
    // No authentication handler, as for a WebSocket nothing listens to.
    std::move(factory_).Run(request_.url, std::move(additional_headers),
                            std::move(network), mojo::NullRemote(),
                            network_headers_.BindNewPipeAndPassRemote());
  }

  // ElectronListenedRequest:
  void Received() override { Tell(Event::kResponseStarted, Details()); }
  void Fail(int error) override {
    FailWith(std::string(), error, kNoResponseCode);
  }

  void FailWith(const std::string& message, int error, int response_code) {
    TellFailed(error);
    if (page_.is_connected()) {
      page_->OnFailure(message, error, response_code);
    }
    delete this;
  }

  ElectronWebSocketFactory factory_;
  // The page's end, and the network's once the handshake has started.
  mojo::Remote<network::mojom::WebSocketHandshakeClient> page_;
  mojo::Receiver<network::mojom::WebSocketHandshakeClient> network_{this};
};

}  // namespace

void StartElectronWebSocket(
    base::WeakPtr<ElectronSession> session,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame,
    ElectronWebSocketFactory factory,
    const GURL& url,
    const std::optional<std::string>& user_agent,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page) {
  // Deletes itself.
  (new ElectronWebSocket(std::move(session), std::move(window), frame,
                         main_frame, std::move(factory), url, user_agent,
                         std::move(page)))
      ->Start();
}

}  // namespace domicile
