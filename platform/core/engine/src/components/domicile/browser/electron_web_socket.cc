// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_web_socket.h"

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "mojo/public/cpp/system/data_pipe.h"
#include "net/base/net_errors.h"
#include "net/http/http_request_headers.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/websocket.mojom.h"
#include "url/gurl.h"

namespace domicile {
namespace {

using Event = ElectronWebRequestEvent;

// The response code of a handshake that failed with none.
constexpr int kNoResponseCode = -1;

// One WebSocket of an Electron app's page, walked through its session's
// webRequest listeners until it is open. Owns itself: goes once the page has
// its socket or its failure, or stops waiting.
class ElectronWebSocket final
    : public network::mojom::WebSocketHandshakeClient {
 public:
  ElectronWebSocket(
      base::WeakPtr<ElectronSession> session,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame,
      ElectronWebSocketFactory factory,
      const GURL& url,
      const std::optional<std::string>& user_agent,
      mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page,
      mojo::PendingRemote<network::mojom::TrustedHeaderClient> header_client)
      : session_(std::move(session)),
        window_(std::move(window)),
        frame_(frame),
        main_frame_(main_frame),
        factory_(std::move(factory)),
        url_(url),
        header_client_(std::move(header_client)),
        page_(std::move(page)) {
    if (user_agent.has_value()) {
      headers_.SetHeader(net::HttpRequestHeaders::kUserAgent, *user_agent);
    }
    page_.set_disconnect_handler(base::BindOnce(
        &ElectronWebSocket::Fail, base::Unretained(this), net::ERR_ABORTED));
  }

  ElectronWebSocket(const ElectronWebSocket&) = delete;
  ElectronWebSocket& operator=(const ElectronWebSocket&) = delete;

  void Start() {
    Ask(Event::kBeforeRequest, Details(),
        &ElectronWebSocket::BeforeSendHeaders);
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
    socket_ = std::move(socket);
    client_receiver_ = std::move(client_receiver);
    response_ = std::move(response);
    readable_ = std::move(readable);
    writable_ = std::move(writable);
    // The network lets go of its end with this, which is no failure.
    network_.reset();
    Ask(Event::kHeadersReceived, Details(), &ElectronWebSocket::Open);
  }

 private:
  ~ElectronWebSocket() override = default;

  ElectronWebRequestDetails Details() const {
    ElectronWebRequestDetails details{.id = id_,
                                      .url = url_,
                                      .method = "GET",
                                      .resource_type = "webSocket",
                                      .frame = frame_,
                                      .main_frame = main_frame_};
    if (response_) {
      ElectronHeaders headers;
      for (const network::mojom::HttpHeaderPtr& header : response_->headers) {
        headers.emplace_back(header->name, ElectronHeaderValue(header->value));
      }
      details.response_headers = std::move(headers);
      details.status_code = response_->status_code;
      details.status_line = base::StrCat(
          {"HTTP/", base::NumberToString(response_->http_version.major_value()),
           ".", base::NumberToString(response_->http_version.minor_value()),
           " ", base::NumberToString(response_->status_code), " ",
           ElectronHeaderValue(response_->status_text)});
      if (response_->remote_endpoint.address().IsValid()) {
        details.ip = response_->remote_endpoint.ToStringWithoutPort();
      }
    }
    return details;
  }

  // Asks the session's listener for `event`, or goes straight on when there
  // is none, to `next` unless it cancels.
  void Ask(Event event,
           ElectronWebRequestDetails details,
           void (ElectronWebSocket::*next)(ElectronWebRequestAnswer)) {
    if (!session_) {
      // The app went: its pages close with it.
      Fail(net::ERR_ABORTED);
      return;
    } else if (!session_->ListensFor(event)) {
      (this->*next)(ElectronWebRequestAnswer());
      return;
    }
    session_->AskWebRequest(
        event, window_, std::move(details),
        base::BindOnce(
            [](base::WeakPtr<ElectronWebSocket> socket,
               void (ElectronWebSocket::*next)(ElectronWebRequestAnswer),
               ElectronWebRequestAnswer answer) {
              if (!socket) {
                return;
              } else if (answer.cancel) {
                socket->Fail(net::ERR_BLOCKED_BY_CLIENT);
              } else {
                (socket.get()->*next)(std::move(answer));
              }
            },
            weak_factory_.GetWeakPtr(), next));
  }

  void Tell(Event event, ElectronWebRequestDetails details) {
    if (session_ && session_->ListensFor(event)) {
      session_->TellWebRequest(event, window_, std::move(details));
    }
  }

  void BeforeSendHeaders(ElectronWebRequestAnswer) {
    ElectronWebRequestDetails details = Details();
    details.request_headers = ElectronRequestHeadersOf(headers_);
    Ask(Event::kBeforeSendHeaders, std::move(details),
        &ElectronWebSocket::Connect);
  }

  void Connect(ElectronWebRequestAnswer answer) {
    if (answer.request_headers.has_value()) {
      // All of them, as Electron's requestHeaders are.
      headers_.Clear();
      for (const auto& [name, value] : *answer.request_headers) {
        headers_.SetHeader(name, value);
      }
    }
    ElectronWebRequestDetails details = Details();
    details.request_headers = ElectronRequestHeadersOf(headers_);
    Tell(Event::kSendHeaders, std::move(details));
    std::vector<network::mojom::HttpHeaderPtr> additional_headers;
    for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
         headers_.GetHeaderVector()) {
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
    std::move(factory_).Run(url_, std::move(additional_headers),
                            std::move(network), mojo::NullRemote(),
                            std::move(header_client_));
  }

  void Open(ElectronWebRequestAnswer) {
    Tell(Event::kResponseStarted, Details());
    Tell(Event::kCompleted, Details());
    page_->OnConnectionEstablished(
        std::move(socket_), std::move(client_receiver_), std::move(response_),
        std::move(readable_), std::move(writable_));
    delete this;
  }

  void Fail(int error) { FailWith(std::string(), error, kNoResponseCode); }

  void FailWith(const std::string& message, int error, int response_code) {
    ElectronWebRequestDetails details = Details();
    details.error = net::ErrorToString(error);
    Tell(Event::kErrorOccurred, std::move(details));
    if (page_.is_connected()) {
      page_->OnFailure(message, error, response_code);
    }
    delete this;
  }

  const base::WeakPtr<ElectronSession> session_;
  const std::optional<std::string> window_;
  const ElectronFrame frame_;
  const bool main_frame_;
  ElectronWebSocketFactory factory_;
  const GURL url_;
  const int id_ = NextElectronWebRequestId();
  net::HttpRequestHeaders headers_;
  mojo::PendingRemote<network::mojom::TrustedHeaderClient> header_client_;

  // The page's end, and the network's once the handshake has started.
  mojo::Remote<network::mojom::WebSocketHandshakeClient> page_;
  mojo::Receiver<network::mojom::WebSocketHandshakeClient> network_{this};

  // The open socket, while its listener decides.
  mojo::PendingRemote<network::mojom::WebSocket> socket_;
  mojo::PendingReceiver<network::mojom::WebSocketClient> client_receiver_;
  network::mojom::WebSocketHandshakeResponsePtr response_;
  mojo::ScopedDataPipeConsumerHandle readable_;
  mojo::ScopedDataPipeProducerHandle writable_;

  base::WeakPtrFactory<ElectronWebSocket> weak_factory_{this};
};

}  // namespace

int NextElectronWebRequestId() {
  static int next_id = 1;
  return next_id++;
}

std::string ElectronHeaderValue(std::string_view value) {
  if (base::IsStringUTF8(value)) {
    return std::string(value);
  }
  std::u16string characters;
  for (char byte : value) {
    characters.push_back(static_cast<unsigned char>(byte));
  }
  return base::UTF16ToUTF8(characters);
}

ElectronHeaders ElectronRequestHeadersOf(
    const net::HttpRequestHeaders& headers) {
  ElectronHeaders pairs;
  for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
       headers.GetHeaderVector()) {
    pairs.emplace_back(header.key, ElectronHeaderValue(header.value));
  }
  return pairs;
}

void StartElectronWebSocket(
    base::WeakPtr<ElectronSession> session,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame,
    ElectronWebSocketFactory factory,
    const GURL& url,
    const std::optional<std::string>& user_agent,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page,
    mojo::PendingRemote<network::mojom::TrustedHeaderClient> header_client) {
  // Deletes itself.
  (new ElectronWebSocket(std::move(session), std::move(window), frame,
                         main_frame, std::move(factory), url, user_agent,
                         std::move(page), std::move(header_client)))
      ->Start();
}

}  // namespace domicile
