// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/login_page_interceptor.h"

#include <optional>
#include <string>
#include <utility>

#include "base/containers/span.h"
#include "base/functional/bind.h"
#include "components/domicile/browser/login_page.h"
#include "components/domicile/browser/web_view_guest.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/url_loader_request_interceptor.h"
#include "content/public/browser/web_contents.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "mojo/public/cpp/system/data_pipe.h"
#include "net/base/net_errors.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_version.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/url_loader_completion_status.h"
#include "services/network/public/mojom/url_loader.mojom.h"
#include "services/network/public/mojom/url_response_head.mojom.h"

namespace domicile {

namespace {

network::mojom::URLResponseHeadPtr Head() {
  auto head = network::mojom::URLResponseHead::New();
  head->mime_type = "text/html";
  head->charset = "utf-8";
  head->headers =
      net::HttpResponseHeaders::Builder(net::HttpVersion(1, 1), "200 OK")
          .AddHeader("Content-Type", "text/html; charset=utf-8")
          .AddHeader("Content-Security-Policy", kLoginPageContentSecurityPolicy)
          .AddHeader("Cache-Control", "no-store")
          .Build();
  return head;
}

// Answers with `document`, or refuses when it is null.
void Answer(std::optional<std::string> document,
            const network::ResourceRequest& request,
            mojo::PendingReceiver<network::mojom::URLLoader> loader,
            mojo::PendingRemote<network::mojom::URLLoaderClient> client) {
  mojo::Remote<network::mojom::URLLoaderClient> remote(std::move(client));
  if (!document.has_value()) {
    remote->OnComplete(
        network::URLLoaderCompletionStatus(net::ERR_BLOCKED_BY_CLIENT));
    return;
  }
  mojo::ScopedDataPipeProducerHandle producer;
  mojo::ScopedDataPipeConsumerHandle consumer;
  size_t written = 0;
  if (mojo::CreateDataPipe(document->size(), producer, consumer) !=
          MOJO_RESULT_OK ||
      producer->WriteData(base::as_byte_span(*document),
                          MOJO_WRITE_DATA_FLAG_ALL_OR_NONE,
                          written) != MOJO_RESULT_OK) {
    remote->OnComplete(
        network::URLLoaderCompletionStatus(net::ERR_INSUFFICIENT_RESOURCES));
    return;
  }
  producer.reset();
  remote->OnReceiveResponse(Head(), std::move(consumer), std::nullopt);
  remote->OnComplete(network::URLLoaderCompletionStatus(net::OK));
}

class LoginPageInterceptor final : public content::URLLoaderRequestInterceptor {
 public:
  explicit LoginPageInterceptor(LoginPage page) : page_(std::move(page)) {}

  // content::URLLoaderRequestInterceptor:
  void MaybeCreateLoader(const network::ResourceRequest& request,
                         content::BrowserContext* context,
                         LoaderCallback callback) override {
    std::move(callback).Run(base::BindOnce(
        &Answer, request.url == page_.url
                     ? std::make_optional(LoginPageDocument(page_))
                     : std::nullopt));
  }

 private:
  const LoginPage page_;
};

}  // namespace

std::unique_ptr<content::URLLoaderRequestInterceptor> LoginPageInterceptorFor(
    content::FrameTreeNodeId frame) {
  content::WebContents* contents =
      content::WebContents::FromFrameTreeNodeId(frame);
  WebViewGuest* guest =
      contents ? WebViewGuest::FromWebContents(contents) : nullptr;
  if (!guest || !guest->login_page().has_value() ||
      contents->GetPrimaryMainFrame()->GetFrameTreeNodeId() != frame) {
    return nullptr;
  }
  return std::make_unique<LoginPageInterceptor>(*guest->login_page());
}

}  // namespace domicile
