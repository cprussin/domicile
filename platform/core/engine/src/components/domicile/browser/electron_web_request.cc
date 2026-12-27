// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_web_request.h"

#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/functional/bind.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/strcat.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_web_socket.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "net/base/ip_endpoint.h"
#include "net/base/net_errors.h"
#include "net/http/http_request_headers.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_status_code.h"
#include "net/http/http_util.h"
#include "net/ssl/ssl_info.h"
#include "net/url_request/redirect_info.h"
#include "services/network/public/cpp/http_request_headers_update_params.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/url_loader_completion_status.h"
#include "services/network/public/mojom/early_hints.mojom.h"
#include "services/network/public/mojom/fetch_api.mojom-shared.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/url_loader.mojom.h"
#include "services/network/public/mojom/url_loader_factory.mojom.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

using Event = ElectronWebRequestEvent;

ElectronHeaders ResponseHeadersOf(const net::HttpResponseHeaders& headers) {
  ElectronHeaders pairs;
  size_t iterator = 0;
  std::string name;
  std::string value;
  while (headers.EnumerateHeaderLines(&iterator, &name, &value)) {
    pairs.emplace_back(name, ElectronHeaderValue(value));
  }
  return pairs;
}

// Electron's resourceType for what `request` loads.
std::string ResourceTypeOf(const network::ResourceRequest& request) {
  using network::mojom::RequestDestination;
  switch (request.destination) {
    case RequestDestination::kDocument:
      return "mainFrame";
    case RequestDestination::kFrame:
    case RequestDestination::kIframe:
    case RequestDestination::kFencedframe:
      return "subFrame";
    case RequestDestination::kStyle:
      return "stylesheet";
    case RequestDestination::kScript:
    case RequestDestination::kWorker:
    case RequestDestination::kSharedWorker:
    case RequestDestination::kServiceWorker:
    case RequestDestination::kAudioWorklet:
    case RequestDestination::kPaintWorklet:
      return "script";
    case RequestDestination::kImage:
      return "image";
    case RequestDestination::kFont:
      return "font";
    case RequestDestination::kObject:
    case RequestDestination::kEmbed:
      return "object";
    case RequestDestination::kAudio:
    case RequestDestination::kVideo:
    case RequestDestination::kTrack:
      return "media";
    case RequestDestination::kReport:
      return "cspReport";
    case RequestDestination::kEmpty:
      // fetch() and XMLHttpRequest.
      return "xhr";
    default:
      return "other";
  }
}

// The update that turns `before` into `after`.
network::HttpRequestHeadersUpdateParams UpdateBetween(
    const net::HttpRequestHeaders& before,
    const net::HttpRequestHeaders& after) {
  network::HttpRequestHeadersUpdateParams update;
  for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
       before.GetHeaderVector()) {
    if (!after.HasHeader(header.key)) {
      update.RemoveHeader(header.key);
    }
  }
  for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
       after.GetHeaderVector()) {
    if (before.GetHeader(header.key) != header.value) {
      update.SetHeader(header.key, header.value);
    }
  }
  return update;
}

// `headers` as an answer to onHeadersReceived changes them, or null when it
// doesn't.
scoped_refptr<net::HttpResponseHeaders> ChangedHeaders(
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

// A request walked through its session's webRequest listeners, and what the
// network asks about its headers. Owns itself.
class ListenedRequest : public network::mojom::TrustedHeaderClient {
 public:
  ListenedRequest(const ListenedRequest&) = delete;
  ListenedRequest& operator=(const ListenedRequest&) = delete;

  // network::mojom::TrustedHeaderClient:
  void OnBeforeSendHeaders(const GURL& request_url,
                           const net::HttpRequestHeaders& headers,
                           OnBeforeSendHeadersCallback callback) override {
    sending_ = headers;
    send_ = std::move(callback);
    AskAboutSending(base::BindOnce(&ListenedRequest::Send,
                                   // Ask drops it once this goes.
                                   base::Unretained(this)));
  }
  void OnHeadersReceived(const std::string& headers,
                         const net::IPEndPoint& remote_endpoint,
                         const std::optional<net::SSLInfo>& ssl_info,
                         OnHeadersReceivedCallback callback) override {
    response_ = network::mojom::URLResponseHead::New();
    response_->headers =
        base::MakeRefCounted<net::HttpResponseHeaders>(headers);
    response_->remote_endpoint = remote_endpoint;
    receive_ = std::move(callback);
    Ask(Event::kHeadersReceived, Details(),
        base::BindOnce(&ListenedRequest::Receive, base::Unretained(this)));
  }

 protected:
  ListenedRequest(base::WeakPtr<ElectronSession> session,
                  std::optional<std::string> window,
                  ElectronFrame frame,
                  bool main_frame,
                  const network::ResourceRequest& request)
      : session_(std::move(session)),
        window_(std::move(window)),
        frame_(frame),
        main_frame_(main_frame),
        request_(request) {}
  ~ListenedRequest() override = default;

  // Ends the request with `error`, and deletes this.
  virtual void Fail(int error) = 0;

  // The network has the listener's word on the response's headers.
  virtual void Received() {}

  ElectronWebRequestDetails Details() const {
    ElectronWebRequestDetails details{.id = id_,
                                      .url = request_.url,
                                      .method = request_.method,
                                      .resource_type = ResourceTypeOf(request_),
                                      .referrer = request_.referrer.is_valid()
                                                      ? request_.referrer.spec()
                                                      : std::string(),
                                      .frame = frame_,
                                      .main_frame = main_frame_};
    if (response_ && response_->headers) {
      details.response_headers = ResponseHeadersOf(*response_->headers);
      details.status_code = response_->headers->response_code();
      details.status_line =
          ElectronHeaderValue(response_->headers->GetStatusLine());
      details.from_cache = response_->was_fetched_via_cache;
      if (response_->remote_endpoint.address().IsValid()) {
        details.ip = response_->remote_endpoint.ToStringWithoutPort();
      }
    }
    return details;
  }

  // Asks the session's listener for `event`, or goes straight on when there
  // is none, to `next` unless it cancels. Once this has gone, `next` never
  // runs.
  void Ask(Event event,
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
    session_->AskWebRequest(event, window_, std::move(details),
                            base::BindOnce(
                                [](base::WeakPtr<ListenedRequest> request,
                                   ElectronWebRequestAnswered next,
                                   ElectronWebRequestAnswer answer) {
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

  void Tell(Event event, ElectronWebRequestDetails details) {
    if (session_ && session_->ListensFor(event)) {
      session_->TellWebRequest(event, window_, std::move(details));
    }
  }

  void TellFailed(int error) {
    ElectronWebRequestDetails details = Details();
    details.error = net::ErrorToString(error);
    Tell(Event::kErrorOccurred, std::move(details));
  }

  // onBeforeSendHeaders and onSendHeaders, about `sending_`, then `next`.
  void AskAboutSending(base::OnceClosure next) {
    ElectronWebRequestDetails details = Details();
    details.request_headers = ElectronRequestHeadersOf(sending_);
    Ask(Event::kBeforeSendHeaders, std::move(details),
        base::BindOnce(&ListenedRequest::AboutToSend, base::Unretained(this),
                       std::move(next)));
  }

 private:
  void AboutToSend(base::OnceClosure next, ElectronWebRequestAnswer answer) {
    if (answer.request_headers.has_value()) {
      // All of them, as Electron's requestHeaders are.
      sending_.Clear();
      for (const auto& [name, value] : *answer.request_headers) {
        sending_.SetHeader(name, value);
      }
    }
    ElectronWebRequestDetails details = Details();
    details.request_headers = ElectronRequestHeadersOf(sending_);
    Tell(Event::kSendHeaders, std::move(details));
    std::move(next).Run();
  }

  void Send() {
    std::move(send_).Run(net::OK, sending_,
                         /*extended_net_log_events=*/std::nullopt);
  }

  void Receive(ElectronWebRequestAnswer answer) {
    std::optional<std::string> changed;
    if (scoped_refptr<net::HttpResponseHeaders> headers =
            ChangedHeaders(*response_->headers, answer)) {
      changed = headers->raw_headers();
      response_->headers = std::move(headers);
    }
    std::move(receive_).Run(net::OK, changed,
                            /*preserve_fragment_on_redirect_url=*/std::nullopt);
    Received();
  }

  const base::WeakPtr<ElectronSession> session_;
  const std::optional<std::string> window_;
  const ElectronFrame frame_;
  const bool main_frame_;
  const int id_ = NextElectronWebRequestId();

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
  base::WeakPtrFactory<ListenedRequest> weak_factory_{this};
};

// The OPTIONS request the network service makes before a page's cross-origin
// one. Only what it asks about the headers is known of it.
class Preflight final : public ListenedRequest {
 public:
  static void Start(
      base::WeakPtr<ElectronSession> session,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame,
      const network::ResourceRequest& request,
      mojo::PendingReceiver<network::mojom::TrustedHeaderClient> headers) {
    // Deletes itself.
    (new Preflight(std::move(session), std::move(window), frame, main_frame,
                   request, std::move(headers)))
        ->BeforeRequest();
  }

 private:
  Preflight(base::WeakPtr<ElectronSession> session,
            std::optional<std::string> window,
            ElectronFrame frame,
            bool main_frame,
            const network::ResourceRequest& request,
            mojo::PendingReceiver<network::mojom::TrustedHeaderClient> headers)
      : ListenedRequest(std::move(session),
                        std::move(window),
                        frame,
                        main_frame,
                        request) {
    network_headers_.Bind(std::move(headers));
    network_headers_.set_disconnect_handler(
        base::BindOnce(&Preflight::NetworkWent, base::Unretained(this)));
    // It has started already, and waits to send its headers.
    network_headers_.Pause();
  }
  ~Preflight() override = default;

  void BeforeRequest() {
    Ask(Event::kBeforeRequest, Details(),
        base::BindOnce(&Preflight::AfterBeforeRequest, base::Unretained(this)));
  }

  void AfterBeforeRequest(ElectronWebRequestAnswer answer) {
    if (answer.redirect_url.has_value()) {
      // fetch has a preflight's redirect fail it.
      Fail(net::ERR_FAILED);
      return;
    }
    network_headers_.Resume();
  }

  // ListenedRequest:
  void Received() override {
    if (response_->headers->response_code() ==
        net::HTTP_PROXY_AUTHENTICATION_REQUIRED) {
      // The network signs in to the proxy and asks again.
      return;
    }
    Tell(Event::kResponseStarted, Details());
    Tell(Event::kCompleted, Details());
    completed_ = true;
  }
  void Fail(int error) override {
    TellFailed(error);
    delete this;
  }

  void NetworkWent() {
    if (completed_) {
      delete this;
    } else {
      Fail(net::ERR_FAILED);
    }
  }

  bool completed_ = false;
};

}  // namespace

// One request of an Electron page that goes to the network. Goes once the page
// has its answer, or stops listening.
class ElectronWebRequestLoader final : public ListenedRequest,
                                       public network::mojom::URLLoader,
                                       public network::mojom::URLLoaderClient {
 public:
  ElectronWebRequestLoader(
      base::WeakPtr<ElectronSession> session,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame,
      mojo::PendingRemote<network::mojom::URLLoaderFactory> network,
      scoped_refptr<ElectronRequestHeaders> headers,
      int32_t request_id,
      uint32_t options,
      const network::ResourceRequest& request,
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client,
      const net::MutableNetworkTrafficAnnotationTag& traffic_annotation)
      : ListenedRequest(std::move(session),
                        std::move(window),
                        frame,
                        main_frame,
                        request),
        network_(std::move(network)),
        headers_(std::move(headers)),
        request_id_(request_id),
        options_(options),
        traffic_annotation_(traffic_annotation),
        loader_receiver_(this, std::move(loader)),
        client_(std::move(client)) {
    loader_receiver_.set_disconnect_handler(
        base::BindOnce(&ElectronWebRequestLoader::Fail, base::Unretained(this),
                       net::ERR_ABORTED));
    client_.set_disconnect_handler(
        base::BindOnce(&ElectronWebRequestLoader::Fail, base::Unretained(this),
                       net::ERR_ABORTED));
    if (headers_) {
      headers_->Add(request_id_, weak_factory_.GetWeakPtr());
    }
  }

  // onBeforeRequest, the first of the request's events, and of each
  // redirect's.
  void BeforeRequest() {
    Ask(Event::kBeforeRequest, Details(),
        base::BindOnce(&ElectronWebRequestLoader::AfterBeforeRequest,
                       base::Unretained(this)));
  }

  // The network's questions about this request's headers. It starts a load
  // anew for some redirects, whose questions replace the last one's.
  void TakeHeaders(
      mojo::PendingReceiver<network::mojom::TrustedHeaderClient> receiver) {
    network_headers_.reset();
    network_headers_.Bind(std::move(receiver));
  }

  // network::mojom::URLLoader:
  void FollowRedirect(
      network::HttpRequestHeadersUpdateParams headers_update_params,
      const std::optional<GURL>& new_url) override {
    if (!redirect_.has_value()) {
      loader_receiver_.ReportBadMessage(
          "followed a redirect the request was not given");
      delete this;
      return;
    }
    const net::RedirectInfo redirect = *std::exchange(redirect_, std::nullopt);
    headers_before_follow_ = request_.headers;
    headers_update_params.Apply(request_.headers, request_.cors_exempt_headers);
    request_.url = new_url.value_or(redirect.new_url);
    request_.method = redirect.new_method;
    if (request_.method == net::HttpRequestHeaders::kGetMethod) {
      // A POST that a redirect made a GET leaves its body behind.
      request_.request_body = nullptr;
    }
    request_.site_for_cookies = redirect.new_site_for_cookies;
    request_.referrer = GURL(redirect.new_referrer);
    request_.referrer_policy = redirect.new_referrer_policy;
    follow_new_url_ = new_url;
    BeforeRequest();
  }
  void SetPriority(net::RequestPriority priority,
                   int32_t intra_priority_value) override {
    if (target_) {
      target_->SetPriority(priority, intra_priority_value);
    }
  }

  // network::mojom::URLLoaderClient:
  void OnReceiveEarlyHints(network::mojom::EarlyHintsPtr early_hints) override {
    client_->OnReceiveEarlyHints(std::move(early_hints));
  }
  void OnReceiveResponse(
      network::mojom::URLResponseHeadPtr head,
      mojo::ScopedDataPipeConsumerHandle body,
      std::optional<mojo_base::BigBuffer> cached_metadata) override {
    body_ = std::move(body);
    cached_metadata_ = std::move(cached_metadata);
    TakeHead(std::move(head));
    if (headers_) {
      // The listener has had its say, in OnHeadersReceived.
      StartResponse();
      return;
    }
    // Nothing more from the network until the listener has answered.
    network_client_.Pause();
    Ask(Event::kHeadersReceived, Details(),
        base::BindOnce(&ElectronWebRequestLoader::AfterHeadersReceived,
                       base::Unretained(this)));
  }
  void OnReceiveRedirect(const net::RedirectInfo& redirect_info,
                         network::mojom::URLResponseHeadPtr head) override {
    TakeHead(std::move(head));
    Redirect(redirect_info);
  }
  void OnUploadProgress(int64_t current_position,
                        int64_t total_size,
                        OnUploadProgressCallback callback) override {
    client_->OnUploadProgress(current_position, total_size,
                              std::move(callback));
  }
  void OnTransferSizeUpdated(int32_t transfer_size_diff) override {
    client_->OnTransferSizeUpdated(transfer_size_diff);
  }
  void OnComplete(const network::URLLoaderCompletionStatus& status) override {
    if (status.error_code == net::OK) {
      Tell(Event::kCompleted, Details());
    } else {
      TellFailed(status.error_code);
    }
    client_->OnComplete(status);
    delete this;
  }

 private:
  ~ElectronWebRequestLoader() override {
    if (headers_) {
      headers_->Remove(request_id_, *this);
    }
  }

  void AfterBeforeRequest(ElectronWebRequestAnswer answer) {
    if (answer.redirect_url.has_value()) {
      RedirectTo(*answer.redirect_url, net::HTTP_TEMPORARY_REDIRECT,
                 base::MakeRefCounted<net::HttpResponseHeaders>(
                     net::HttpUtil::AssembleRawHeaders(base::StrCat(
                         {"HTTP/1.1 307 Internal Redirect\nLocation: ",
                          answer.redirect_url->spec(),
                          "\nNon-Authoritative-Reason: WebRequest API\n\n"}))));
    } else if (headers_) {
      // The network asks about the headers once it has them all.
      Load(request_.headers);
    } else {
      sending_ = request_.headers;
      AskAboutSending(base::BindOnce(
          [](ElectronWebRequestLoader* self) {
            self->request_.headers = self->sending_;
            self->Load(self->sending_);
          },
          base::Unretained(this)));
    }
  }

  // Starts the network's load, or has it follow the redirect it gave, with
  // `headers`.
  void Load(const net::HttpRequestHeaders& headers) {
    if (target_) {
      target_->FollowRedirect(
          UpdateBetween(*std::exchange(headers_before_follow_, std::nullopt),
                        headers),
          std::exchange(follow_new_url_, std::nullopt));
      return;
    }
    network_->CreateLoaderAndStart(
        target_.BindNewPipeAndPassReceiver(), request_id_,
        headers_ ? options_ | network::mojom::kURLLoadOptionUseHeaderClient
                 : options_,
        request_, network_client_.BindNewPipeAndPassRemote(),
        traffic_annotation_);
    // The network ends a load through its client, OnComplete; a client
    // that goes without one is a network service that went.
    network_client_.set_disconnect_handler(
        base::BindOnce(&ElectronWebRequestLoader::Fail, base::Unretained(this),
                       net::ERR_FAILED));
  }

  // The response, with the headers the network asked about: those it gives
  // with it have no cookies. It asks nothing about a redirect of its own, as
  // to https.
  void TakeHead(network::mojom::URLResponseHeadPtr head) {
    scoped_refptr<net::HttpResponseHeaders> asked_about =
        response_ ? response_->headers : nullptr;
    response_ = std::move(head);
    if (asked_about) {
      response_->headers = std::move(asked_about);
    }
  }

  void AfterHeadersReceived(ElectronWebRequestAnswer answer) {
    network_client_.Resume();
    scoped_refptr<net::HttpResponseHeaders> changed =
        ChangedHeaders(*response_->headers, answer);
    std::string location;
    if (!changed) {
      StartResponse();
    } else if (!changed->IsRedirect(&location)) {
      response_->headers = std::move(changed);
      StartResponse();
    } else if (const GURL url = request_.url.Resolve(location);
               url.is_valid()) {
      const int status = changed->response_code();
      RedirectTo(url, status, std::move(changed));
    } else {
      Fail(net::ERR_INVALID_REDIRECT);
    }
  }

  void StartResponse() {
    Tell(Event::kResponseStarted, Details());
    client_->OnReceiveResponse(response_.Clone(), std::move(body_),
                               std::move(cached_metadata_));
  }

  // The app's redirect: the page is told of one the network never gave, and
  // follows it to a request that starts again.
  void RedirectTo(const GURL& url,
                  int status,
                  scoped_refptr<net::HttpResponseHeaders> headers) {
    target_.reset();
    network_client_.reset();
    network_headers_.reset();
    headers_before_follow_.reset();
    follow_new_url_.reset();
    body_.reset();
    cached_metadata_.reset();
    const net::RedirectInfo redirect = net::RedirectInfo::ComputeRedirectInfo(
        request_.method, request_.url, request_.site_for_cookies,
        request_.update_first_party_url_on_redirect
            ? net::RedirectInfo::FirstPartyURLPolicy::UPDATE_URL_ON_REDIRECT
            : net::RedirectInfo::FirstPartyURLPolicy::NEVER_CHANGE_URL,
        request_.referrer_policy, request_.referrer.spec(),
        request_.request_initiator, status, url,
        /*referrer_policy_header=*/std::nullopt,
        /*insecure_scheme_was_upgraded=*/false, /*copy_fragment=*/false,
        /*is_signed_exchange_fallback_redirect=*/false);
    // A cross-origin redirect taints the request's origin, as fetch says.
    if (request_.request_initiator &&
        !url::IsSameOriginWith(url, request_.url) &&
        !request_.request_initiator->IsSameOriginWith(request_.url)) {
      request_.request_initiator = url::Origin();
    }
    response_ = network::mojom::URLResponseHead::New();
    response_->headers = std::move(headers);
    response_->encoded_data_length = 0;
    Redirect(redirect);
  }

  // Gives the page `redirect`, which it follows or doesn't.
  void Redirect(const net::RedirectInfo& redirect) {
    ElectronWebRequestDetails details = Details();
    details.redirect_url = redirect.new_url;
    Tell(Event::kBeforeRedirect, std::move(details));
    redirect_ = redirect;
    client_->OnReceiveRedirect(redirect, std::exchange(response_, nullptr));
  }

  // ListenedRequest:
  void Fail(int error) override {
    TellFailed(error);
    if (client_.is_connected()) {
      client_->OnComplete(network::URLLoaderCompletionStatus(error));
    }
    delete this;
  }

  mojo::Remote<network::mojom::URLLoaderFactory> network_;
  // Null when the network asks nothing about the headers, which are then the
  // page's and what it may read.
  const scoped_refptr<ElectronRequestHeaders> headers_;
  const int32_t request_id_;
  const uint32_t options_;
  const net::MutableNetworkTrafficAnnotationTag traffic_annotation_;

  // The page's end: what it asks of the load, and where its answer goes.
  mojo::Receiver<network::mojom::URLLoader> loader_receiver_;
  mojo::Remote<network::mojom::URLLoaderClient> client_;
  // The network's end, once the request has started.
  mojo::Remote<network::mojom::URLLoader> target_;
  mojo::Receiver<network::mojom::URLLoaderClient> network_client_{this};

  // The redirect the page was given and has yet to follow.
  std::optional<net::RedirectInfo> redirect_;
  // While following a redirect the network gave: the headers before the
  // page's update, and the URL the page asked for instead.
  std::optional<net::HttpRequestHeaders> headers_before_follow_;
  std::optional<GURL> follow_new_url_;

  // The response's body, while its listener decides.
  mojo::ScopedDataPipeConsumerHandle body_;
  std::optional<mojo_base::BigBuffer> cached_metadata_;

  base::WeakPtrFactory<ElectronWebRequestLoader> weak_factory_{this};
};

ElectronRequestHeaders::ElectronRequestHeaders(
    mojo::PendingReceiver<network::mojom::TrustedURLLoaderHeaderClient>
        receiver,
    base::RepeatingCallback<base::WeakPtr<ElectronSession>()> session_now,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame)
    : receiver_(this, std::move(receiver)),
      session_now_(std::move(session_now)),
      window_(std::move(window)),
      frame_(frame),
      main_frame_(main_frame) {}

ElectronRequestHeaders::~ElectronRequestHeaders() = default;

void ElectronRequestHeaders::Add(
    int32_t request_id,
    base::WeakPtr<ElectronWebRequestLoader> loader) {
  loaders_.insert_or_assign(request_id, std::move(loader));
}

void ElectronRequestHeaders::Remove(int32_t request_id,
                                    const ElectronWebRequestLoader& loader) {
  // A page may give two requests one number: the later has it.
  const auto found = loaders_.find(request_id);
  if (found != loaders_.end() && found->second.get() == &loader) {
    loaders_.erase(found);
  }
}

void ElectronRequestHeaders::OnLoaderCreated(
    int32_t request_id,
    mojo::PendingReceiver<network::mojom::TrustedHeaderClient> receiver) {
  // Dropping the questions of a request that has gone ends its load.
  const auto found = loaders_.find(request_id);
  if (found != loaders_.end()) {
    found->second->TakeHeaders(std::move(receiver));
  }
}

void ElectronRequestHeaders::OnLoaderForCorsPreflightCreated(
    const network::ResourceRequest& request,
    mojo::PendingReceiver<network::mojom::TrustedHeaderClient> receiver) {
  Preflight::Start(session_now_.Run(), window_, frame_, main_frame_, request,
                   std::move(receiver));
}

void ElectronRequestHeaders::OnLoaderFailedWithRemoteEndpoint(
    int32_t request_id,
    const net::IPEndPoint& remote_endpoint) {
  // Electron tells its listeners nothing of it.
}

void StartElectronWebRequest(
    base::WeakPtr<ElectronSession> session,
    std::optional<std::string> window,
    ElectronFrame frame,
    bool main_frame,
    mojo::PendingRemote<network::mojom::URLLoaderFactory> network,
    scoped_refptr<ElectronRequestHeaders> headers,
    int32_t request_id,
    uint32_t options,
    const network::ResourceRequest& request,
    mojo::PendingReceiver<network::mojom::URLLoader> loader,
    mojo::PendingRemote<network::mojom::URLLoaderClient> client,
    const net::MutableNetworkTrafficAnnotationTag& traffic_annotation) {
  // Deletes itself.
  (new ElectronWebRequestLoader(std::move(session), std::move(window), frame,
                                main_frame, std::move(network),
                                request_id == 0 ? nullptr : std::move(headers),
                                request_id, options, request, std::move(loader),
                                std::move(client), traffic_annotation))
      ->BeforeRequest();
}

}  // namespace domicile
