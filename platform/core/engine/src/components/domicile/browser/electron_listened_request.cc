// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_listened_request.h"

#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/functional/bind.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "net/base/ip_endpoint.h"
#include "net/base/net_errors.h"
#include "net/http/http_request_headers.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_util.h"
#include "net/ssl/ssl_info.h"
#include "url/gurl.h"

namespace domicile {
namespace {

using Event = ElectronWebRequestEvent;

int NextId() {
  static int next_id = 1;
  return next_id++;
}

// A header's value as JavaScript reads it: bytes that are not UTF-8 become the
// characters with their codes, as fetch's Headers shows them.
std::string HeaderValue(std::string_view value) {
  if (base::IsStringUTF8(value)) {
    return std::string(value);
  }
  std::u16string characters;
  for (char byte : value) {
    characters.push_back(static_cast<unsigned char>(byte));
  }
  return base::UTF16ToUTF8(characters);
}

ElectronHeaders RequestHeadersOf(const net::HttpRequestHeaders& headers) {
  ElectronHeaders pairs;
  for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
       headers.GetHeaderVector()) {
    pairs.emplace_back(header.key, HeaderValue(header.value));
  }
  return pairs;
}

ElectronHeaders ResponseHeadersOf(const net::HttpResponseHeaders& headers) {
  ElectronHeaders pairs;
  size_t iterator = 0;
  std::string name;
  std::string value;
  while (headers.EnumerateHeaderLines(&iterator, &name, &value)) {
    pairs.emplace_back(name, HeaderValue(value));
  }
  return pairs;
}

}  // namespace

void ElectronListenedRequest::OnBeforeSendHeaders(
    const GURL& request_url,
    const net::HttpRequestHeaders& headers,
    OnBeforeSendHeadersCallback callback) {
  sending_ = headers;
  send_ = std::move(callback);
  AskAboutSending(base::BindOnce(&ElectronListenedRequest::Send,
                                 // Ask drops it once this goes.
                                 base::Unretained(this)));
}

void ElectronListenedRequest::OnHeadersReceived(
    const std::string& headers,
    const net::IPEndPoint& remote_endpoint,
    const std::optional<net::SSLInfo>& ssl_info,
    OnHeadersReceivedCallback callback) {
  response_ = network::mojom::URLResponseHead::New();
  response_->headers = base::MakeRefCounted<net::HttpResponseHeaders>(headers);
  response_->remote_endpoint = remote_endpoint;
  receive_ = std::move(callback);
  Ask(Event::kHeadersReceived, Details(),
      base::BindOnce(&ElectronListenedRequest::Receive, base::Unretained(this),
                     response_->headers));
}

ElectronListenedRequest::ElectronListenedRequest(
    base::WeakPtr<ElectronSession> session,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame,
    std::string resource_type,
    const network::ResourceRequest& request)
    : session_(std::move(session)),
      window_(std::move(window)),
      frame_(frame),
      main_frame_(main_frame),
      resource_type_(std::move(resource_type)),
      id_(NextId()),
      request_(request) {}

ElectronListenedRequest::~ElectronListenedRequest() = default;

ElectronWebRequestDetails ElectronListenedRequest::Details() const {
  ElectronWebRequestDetails details{.id = id_,
                                    .url = request_.url,
                                    .method = request_.method,
                                    .resource_type = resource_type_,
                                    .referrer = request_.referrer.is_valid()
                                                    ? request_.referrer.spec()
                                                    : std::string(),
                                    .frame = frame_,
                                    .main_frame = main_frame_};
  if (response_ && response_->headers) {
    details.response_headers = ResponseHeadersOf(*response_->headers);
    details.status_code = response_->headers->response_code();
    details.status_line = HeaderValue(response_->headers->GetStatusLine());
    details.from_cache = response_->was_fetched_via_cache;
    if (response_->remote_endpoint.address().IsValid()) {
      details.ip = response_->remote_endpoint.ToStringWithoutPort();
    }
  }
  return details;
}

void ElectronListenedRequest::Ask(ElectronWebRequestEvent event,
                                  ElectronWebRequestDetails details,
                                  ElectronWebRequestAnswered next) {
  if (!session_) {
    // The app went: its pages close with it.
    Fail(net::ERR_ABORTED);
    return;
  } else if (!session_->ListensFor(event)) {
    std::move(next).Run(ElectronWebRequestAnswer());
    return;
  }
  session_->AskWebRequest(
      event, window_, std::move(details),
      base::BindOnce(
          [](base::WeakPtr<ElectronListenedRequest> request,
             ElectronWebRequestAnswered next, ElectronWebRequestAnswer answer) {
            if (!request) {
              return;
            } else if (answer.cancel) {
              request->Fail(net::ERR_BLOCKED_BY_CLIENT);
            } else {
              std::move(next).Run(std::move(answer));
            }
          },
          weak_factory_.GetWeakPtr(), std::move(next)));
}

void ElectronListenedRequest::Tell(ElectronWebRequestEvent event,
                                   ElectronWebRequestDetails details) {
  if (session_ && session_->ListensFor(event)) {
    session_->TellWebRequest(event, window_, std::move(details));
  }
}

void ElectronListenedRequest::TellFailed(int error) {
  ElectronWebRequestDetails details = Details();
  details.error = net::ErrorToString(error);
  Tell(Event::kErrorOccurred, std::move(details));
}

void ElectronListenedRequest::AskAboutSending(base::OnceClosure next) {
  ElectronWebRequestDetails details = Details();
  details.request_headers = RequestHeadersOf(sending_);
  Ask(Event::kBeforeSendHeaders, std::move(details),
      base::BindOnce(&ElectronListenedRequest::AboutToSend,
                     base::Unretained(this), std::move(next)));
}

// static
scoped_refptr<net::HttpResponseHeaders> ElectronListenedRequest::ChangedHeaders(
    const net::HttpResponseHeaders& headers,
    const ElectronWebRequestAnswer& answer) {
  if (!answer.response_headers.has_value() && !answer.status_line.has_value()) {
    return nullptr;
  }
  std::string raw = answer.status_line.value_or(headers.GetStatusLine());
  raw.push_back('\n');
  for (const auto& [name, value] :
       answer.response_headers.value_or(ResponseHeadersOf(headers))) {
    base::StrAppend(&raw, {name, ": ", value, "\n"});
  }
  raw.push_back('\n');
  return base::MakeRefCounted<net::HttpResponseHeaders>(
      net::HttpUtil::AssembleRawHeaders(raw));
}

void ElectronListenedRequest::AboutToSend(base::OnceClosure next,
                                          ElectronWebRequestAnswer answer) {
  if (answer.request_headers.has_value()) {
    // All of them, as Electron's requestHeaders are.
    sending_.Clear();
    for (const auto& [name, value] : *answer.request_headers) {
      sending_.SetHeader(name, value);
    }
  }
  ElectronWebRequestDetails details = Details();
  details.request_headers = RequestHeadersOf(sending_);
  Tell(Event::kSendHeaders, std::move(details));
  std::move(next).Run();
}

void ElectronListenedRequest::Send() {
  std::move(send_).Run(net::OK, sending_,
                       /*extended_net_log_events=*/std::nullopt);
}

void ElectronListenedRequest::Receive(
    scoped_refptr<net::HttpResponseHeaders> headers,
    ElectronWebRequestAnswer answer) {
  std::optional<std::string> changed;
  if (scoped_refptr<net::HttpResponseHeaders> others =
          ChangedHeaders(*headers, answer)) {
    changed = others->raw_headers();
    // A page that gives two requests one number may have had this one
    // redirected meanwhile.
    if (response_) {
      response_->headers = std::move(others);
    }
  }
  std::move(receive_).Run(net::OK, changed,
                          /*preserve_fragment_on_redirect_url=*/std::nullopt);
  Received();
}

}  // namespace domicile
