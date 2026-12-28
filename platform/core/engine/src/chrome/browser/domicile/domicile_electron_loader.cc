// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_electron_loader.h"

#include <cstddef>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <tuple>
#include <utility>
#include <variant>
#include <vector>

#include "base/byte_size.h"
#include "base/containers/span.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/self_deleting.h"
#include "base/memory/weak_ptr.h"
#include "base/notreached.h"
#include "base/numerics/safe_conversions.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/string_view_util.h"
#include "base/strings/utf_string_conversions.h"
#include "chrome/browser/domicile/domicile_electron_page.h"
#include "chrome/browser/domicile/domicile_electron_socket.h"
#include "chrome/browser/domicile/domicile_electron_storage.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_web_request.h"
#include "components/domicile/browser/electron_web_socket.h"
#include "components/domicile/browser/waiting_bytes.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/browser/web_view_partition.h"
#include "content/public/browser/file_url_loader.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/storage_partition.h"
#include "content/public/browser/storage_partition_config.h"
#include "content/public/browser/web_contents.h"
#include "content/public/common/referrer.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "mojo/public/cpp/system/data_pipe.h"
#include "mojo/public/cpp/system/data_pipe_drainer.h"
#include "mojo/public/cpp/system/data_pipe_producer.h"
#include "mojo/public/cpp/system/string_data_source.h"
#include "net/base/filename_util.h"
#include "net/base/mime_util.h"
#include "net/base/net_errors.h"
#include "net/http/http_request_headers.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_util.h"
#include "net/http/http_version.h"
#include "services/network/public/cpp/data_element.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/resource_request_body.h"
#include "services/network/public/cpp/self_deleting_url_loader_factory.h"
#include "services/network/public/cpp/url_loader_completion_status.h"
#include "services/network/public/cpp/url_loader_factory_builder.h"
#include "services/network/public/mojom/data_pipe_getter.mojom.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/referrer_policy.mojom.h"
#include "services/network/public/mojom/url_loader.mojom.h"
#include "services/network/public/mojom/url_loader_factory.mojom.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "services/network/public/mojom/websocket.mojom.h"
#include "third_party/blink/public/common/web_preferences/web_preferences.h"
#include "url/url_constants.h"

namespace domicile {
namespace {

// The most of a request's body the app is given. The browser holds it whole and
// sends it in base64 on one line, which the app's JavaScript reads as one
// string: V8's hold half a gigabyte.
constexpr size_t kMostRequestBody = 256 * 1024 * 1024;

// The most of a response's body that waits for the page to read it. The app
// sends pieces as fast as its handler makes them, and nothing in the protocol
// asks it to slow down, so a page that stops reading, as a paused video does,
// leaves the rest here.
constexpr size_t kMostUnreadResponse = 1024 * 1024 * 1024;

// A header value as a page's Headers reads it: bytes, each a character.
// Header values need not be UTF-8, and the app reads them as JavaScript
// strings, so each byte becomes the character with its code, as fetch does.
std::string AsCharacters(std::string_view value) {
  if (base::IsStringUTF8(value)) {
    return std::string(value);
  }
  std::u16string characters;
  for (char byte : value) {
    characters.push_back(static_cast<unsigned char>(byte));
  }
  return base::UTF16ToUTF8(characters);
}

ElectronHeaders RequestHeaders(const network::ResourceRequest& request) {
  ElectronHeaders headers;
  for (const net::HttpRequestHeaders::HeaderKeyValuePair& header :
       request.headers.GetHeaderVector()) {
    headers.emplace_back(base::ToLowerASCII(header.key),
                         AsCharacters(header.value));
  }
  if (request.referrer.is_valid()) {
    headers.emplace_back("referer", request.referrer.spec());
  }
  return headers;
}

// A page's request to a scheme its session handles, answered by the app.
// Owns itself: goes when the page stops listening, or once its answer is
// all sent.
class ElectronURLLoader final : public network::mojom::URLLoader,
                                public mojo::DataPipeDrainer::Client {
 public:
  static void Start(
      base::WeakPtr<ElectronSession> session,
      const network::ResourceRequest& request,
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client) {
    // Deletes itself.
    (new ElectronURLLoader(std::move(session), request, std::move(loader),
                           std::move(client)))
        ->ReadBody();
  }

  // Reads the request's body, then asks the app.
  void ReadBody();

  ElectronURLLoader(const ElectronURLLoader&) = delete;
  ElectronURLLoader& operator=(const ElectronURLLoader&) = delete;

  // network::mojom::URLLoader:
  void FollowRedirect(
      network::HttpRequestHeadersUpdateParams headers_update_params,
      const std::optional<GURL>& new_url) override {
    // It never redirects, so a page that asks to follow one is not ours.
    receiver_.ReportBadMessage("an Electron protocol load never redirects");
    delete this;
  }
  void SetPriority(net::RequestPriority priority,
                   int32_t intra_priority_value) override {}

  // The app's answer, while this loader is still wanted.
  void Respond(ElectronResponse response);
  void Fail(const std::string& why);
  void Data(std::string bytes);
  void End(const std::optional<std::string>& error);
  // The app's answer will never come: it went, or dropped the request.
  void Abandoned();

  base::WeakPtr<ElectronURLLoader> GetWeakPtr() {
    return weak_factory_.GetWeakPtr();
  }

 private:
  ElectronURLLoader(
      base::WeakPtr<ElectronSession> session,
      const network::ResourceRequest& request,
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client);
  ~ElectronURLLoader() override;

  void Ask();

  // Adds `bytes` to the request's body. False once that passes
  // kMostRequestBody, which fails the request and deletes this.
  [[nodiscard]] bool Append(std::string_view bytes);

  // mojo::DataPipeDrainer::Client, for a body in a data pipe:
  void OnDataAvailable(base::span<const uint8_t> data) override;
  void OnDataComplete() override;

  // Adds `bytes` to the response's body. False once more than
  // kMostUnreadResponse waits for the page, which fails the load and deletes
  // this.
  [[nodiscard]] bool Queue(std::string bytes);

  // Writes the next waiting piece of the body, or completes once it ended.
  void WriteNext();
  void Wrote(size_t bytes, MojoResult result);
  void Complete(int error);

  const base::WeakPtr<ElectronSession> session_;
  network::ResourceRequest request_;
  mojo::Receiver<network::mojom::URLLoader> receiver_;
  mojo::Remote<network::mojom::URLLoaderClient> client_;

  // The app's number for the request, from Ask until its answer is all here.
  std::optional<int> fetch_;

  // The request's body as read so far, and what is left to read of it.
  std::string body_;
  size_t next_element_ = 0;
  std::unique_ptr<mojo::DataPipeDrainer> drainer_;
  mojo::Remote<network::mojom::DataPipeGetter> body_getter_;

  // The response's body: pieces waiting to be written, the writer, and how
  // it ended once it has.
  WaitingBytes waiting_{kMostUnreadResponse};
  std::unique_ptr<mojo::DataPipeProducer> producer_;
  bool writing_ = false;
  std::optional<int> ended_;
  uint64_t body_length_ = 0;

  base::WeakPtrFactory<ElectronURLLoader> weak_factory_{this};
};

// The app's side of one request: hands what the app says to the loader, if
// it is still there.
class LoaderResponder final : public ElectronResponder {
 public:
  explicit LoaderResponder(base::WeakPtr<ElectronURLLoader> loader)
      : loader_(std::move(loader)) {}
  ~LoaderResponder() override {
    if (!finished_ && loader_) {
      loader_->Abandoned();
    }
  }

  void Respond(ElectronResponse response) override {
    finished_ = !std::holds_alternative<ElectronStreamedBody>(response.body);
    if (loader_) {
      loader_->Respond(std::move(response));
    }
  }
  void Fail(const std::string& why) override {
    finished_ = true;
    if (loader_) {
      loader_->Fail(why);
    }
  }
  void Data(std::string bytes) override {
    if (loader_) {
      loader_->Data(std::move(bytes));
    }
  }
  void End(const std::optional<std::string>& error) override {
    finished_ = true;
    if (loader_) {
      loader_->End(error);
    }
  }

 private:
  const base::WeakPtr<ElectronURLLoader> loader_;
  bool finished_ = false;
};

ElectronURLLoader::ElectronURLLoader(
    base::WeakPtr<ElectronSession> session,
    const network::ResourceRequest& request,
    mojo::PendingReceiver<network::mojom::URLLoader> loader,
    mojo::PendingRemote<network::mojom::URLLoaderClient> client)
    : session_(std::move(session)),
      request_(request),
      receiver_(this, std::move(loader)),
      client_(std::move(client)) {
  // A page that stops listening cancels its request; the app's answer then
  // goes nowhere.
  receiver_.set_disconnect_handler(base::BindOnce(
      [](ElectronURLLoader* self) { delete self; }, base::Unretained(this)));
}

ElectronURLLoader::~ElectronURLLoader() {
  if (fetch_.has_value() && session_) {
    session_->CancelFetch(*fetch_);
  }
}

void ElectronURLLoader::ReadBody() {
  if (!request_.request_body) {
    Ask();
    return;
  }
  const std::vector<network::DataElement>& elements =
      *request_.request_body->elements();
  while (next_element_ < elements.size()) {
    const network::DataElement& element = elements[next_element_++];
    switch (element.type()) {
      case network::DataElement::Tag::kBytes:
        if (!Append(element.As<network::DataElementBytes>().AsStringPiece())) {
          return;
        }
        break;
      case network::DataElement::Tag::kDataPipe: {
        // A Blob or a FormData with files: read it all, then go on.
        mojo::ScopedDataPipeProducerHandle producer;
        mojo::ScopedDataPipeConsumerHandle consumer;
        if (mojo::CreateDataPipe(nullptr, producer, consumer) !=
            MOJO_RESULT_OK) {
          Complete(net::ERR_INSUFFICIENT_RESOURCES);
          return;
        }
        body_getter_.Bind(
            element.As<network::DataElementDataPipe>().CloneDataPipeGetter());
        body_getter_->Read(
            std::move(producer),
            base::BindOnce([](network::mojom::DataPipeGetter::ReadResult) {
              // The drainer sees the pipe close; the size adds nothing.
            }));
        drainer_ =
            std::make_unique<mojo::DataPipeDrainer>(this, std::move(consumer));
        return;
      }
      default:
        // A file the page picked, or a stream: Electron gives a handler
        // those as a stream too, which this does not yet.
        LOG(ERROR) << "domicile: an Electron protocol handler cannot yet "
                      "be given a request body that is a file or a "
                      "stream; "
                   << request_.url.possibly_invalid_spec() << " fails.";
        Complete(net::ERR_NOT_IMPLEMENTED);
        return;
    }
  }
  Ask();
}

bool ElectronURLLoader::Append(std::string_view bytes) {
  if (bytes.size() > kMostRequestBody - body_.size()) {
    LOG(ERROR) << "domicile: an Electron protocol handler cannot be given a "
                  "request body over "
               << kMostRequestBody << " bytes; "
               << request_.url.possibly_invalid_spec() << " fails.";
    Complete(net::ERR_INSUFFICIENT_RESOURCES);
    return false;
  }
  body_.append(bytes);
  return true;
}

void ElectronURLLoader::OnDataAvailable(base::span<const uint8_t> data) {
  // Its failing deletes this and the drainer, which allows for that.
  std::ignore = Append(base::as_string_view(data));
}

void ElectronURLLoader::OnDataComplete() {
  drainer_.reset();
  body_getter_.reset();
  ReadBody();
}

void ElectronURLLoader::Ask() {
  if (!session_) {
    Complete(net::ERR_CONNECTION_CLOSED);
    return;
  }
  ElectronFetch fetch{.url = request_.url,
                      .method = request_.method,
                      .headers = RequestHeaders(request_),
                      .body = request_.request_body
                                  ? std::optional(std::move(body_))
                                  : std::nullopt};
  fetch_ = session_->Fetch(std::move(fetch),
                           std::make_unique<LoaderResponder>(GetWeakPtr()));
}

void ElectronURLLoader::Respond(ElectronResponse response) {
  if (!std::holds_alternative<ElectronStreamedBody>(response.body)) {
    fetch_.reset();
  }
  // The builder reads it in Build().
  const std::string status = base::NumberToString(response.status);
  net::HttpResponseHeaders::Builder builder(net::HttpVersion(1, 1), status);
  for (const auto& [name, value] : response.headers) {
    builder.AddHeader(name, value);
  }
  scoped_refptr<net::HttpResponseHeaders> headers = builder.Build();
  if (headers->IsRedirect(nullptr)) {
    // Electron follows a handler's redirect; content's loaders would have
    // to start over in whatever scheme it names. Loudly unsupported until
    // an app needs it.
    LOG(ERROR) << "domicile: an Electron protocol handler redirected "
               << request_.url.possibly_invalid_spec()
               << ", which the engine cannot follow yet.";
    Complete(net::ERR_NOT_IMPLEMENTED);
    return;
  }

  if (const auto* file = std::get_if<base::FilePath>(&response.body)) {
    // The file loader reads it and answers ranges, and its own status
    // stands. Bypassing file: policy is safe: the app named the file, and
    // the app reads any file it likes.
    network::ResourceRequest file_request = request_;
    file_request.url = net::FilePathToFileURL(*file);
    headers->RemoveHeader("content-length");
    // The file loader gives the page these headers as they are, and a
    // module script with no Content-Type fails strict MIME checking, so
    // name the type from the file, as Electron does for a file it serves.
    std::string file_type;
    if (!headers->HasHeader("content-type") &&
        net::GetWellKnownMimeTypeFromFile(*file, &file_type)) {
      headers->SetHeader("Content-Type", file_type);
    }
    content::CreateFileURLLoaderBypassingSecurityChecks(
        file_request, receiver_.Unbind(), client_.Unbind(),
        /*observer=*/nullptr, /*allow_directory_listing=*/false,
        std::move(headers));
    delete this;
    return;
  }

  auto head = network::mojom::URLResponseHead::New();
  std::string mime_type;
  std::string charset;
  headers->GetMimeTypeAndCharset(&mime_type, &charset);
  if (!mime_type.empty()) {
    head->mime_type = mime_type;
    head->charset = charset;
  } else if (!net::GetWellKnownMimeTypeFromFile(
                 base::FilePath::FromUTF8Unsafe(request_.url.path()),
                 &head->mime_type)) {
    // As content does for a response that names none.
    head->mime_type = "text/plain";
  }
  head->headers = std::move(headers);

  mojo::ScopedDataPipeProducerHandle producer;
  mojo::ScopedDataPipeConsumerHandle consumer;
  if (mojo::CreateDataPipe(nullptr, producer, consumer) != MOJO_RESULT_OK) {
    Complete(net::ERR_INSUFFICIENT_RESOURCES);
    return;
  }
  producer_ = std::make_unique<mojo::DataPipeProducer>(std::move(producer));
  client_->OnReceiveResponse(std::move(head), std::move(consumer),
                             std::nullopt);
  if (auto* whole = std::get_if<std::string>(&response.body)) {
    if (Queue(std::move(*whole))) {
      End(std::nullopt);
    }
  }
}

void ElectronURLLoader::Fail(const std::string& why) {
  fetch_.reset();
  LOG(WARNING) << "domicile: an Electron app's protocol handler failed "
               << request_.url.possibly_invalid_spec() << ": " << why;
  Complete(net::ERR_FAILED);
}

void ElectronURLLoader::Data(std::string bytes) {
  // ElectronApp sends pieces only after a streamed response.
  CHECK(producer_);
  std::ignore = Queue(std::move(bytes));
}

bool ElectronURLLoader::Queue(std::string bytes) {
  if (bytes.empty()) {
    return true;
  }
  if (!waiting_.Push(std::move(bytes))) {
    LOG(ERROR) << "domicile: an Electron protocol handler answers faster than "
                  "its page reads, and over "
               << kMostUnreadResponse << " bytes wait; "
               << request_.url.possibly_invalid_spec() << " fails.";
    Complete(net::ERR_INSUFFICIENT_RESOURCES);
    return false;
  }
  WriteNext();
  return true;
}

void ElectronURLLoader::End(const std::optional<std::string>& error) {
  CHECK(producer_);
  fetch_.reset();
  if (error.has_value()) {
    LOG(WARNING) << "domicile: an Electron app's response to "
                 << request_.url.possibly_invalid_spec()
                 << " broke off: " << *error;
  }
  ended_ = error.has_value() ? net::ERR_FAILED : net::OK;
  WriteNext();
}

void ElectronURLLoader::Abandoned() {
  // The app may be going, so its session can't be asked anything.
  fetch_.reset();
  Complete(net::ERR_CONNECTION_CLOSED);
}

void ElectronURLLoader::WriteNext() {
  if (writing_) {
    return;
  } else if (waiting_.empty()) {
    if (ended_.has_value()) {
      Complete(*ended_);
    }
    return;
  }
  writing_ = true;
  const std::string piece = waiting_.Pop();
  body_length_ += piece.size();
  // Copied, as another thread reads it, for a moment after this loader goes
  // too.
  producer_->Write(
      std::make_unique<mojo::StringDataSource>(
          piece, mojo::StringDataSource::AsyncWritingMode::
                     STRING_MAY_BE_INVALIDATED_BEFORE_COMPLETION),
      base::BindOnce(&ElectronURLLoader::Wrote, GetWeakPtr(), piece.size()));
}

void ElectronURLLoader::Wrote(size_t bytes, MojoResult result) {
  writing_ = false;
  if (result != MOJO_RESULT_OK) {
    // The page closed its end of the body: it wants no more.
    Complete(net::ERR_FAILED);
    return;
  }
  if (fetch_.has_value() && session_) {
    session_->FetchTaken(*fetch_, base::checked_cast<int>(bytes));
  }
  WriteNext();
}

void ElectronURLLoader::Complete(int error) {
  network::URLLoaderCompletionStatus status(error);
  status.decoded_body_length = base::ByteSize(body_length_);
  status.encoded_body_length = base::ByteSize(body_length_);
  client_->OnComplete(status);
  delete this;
}

// The session whose app answers a load, as it starts.
using SessionNow = base::RepeatingCallback<base::WeakPtr<ElectronSession>()>;

base::WeakPtr<ElectronSession> SessionOf(content::WebContents* contents) {
  if (contents == nullptr) {
    return nullptr;
  }
  return ElectronPage::SessionOf(*contents);
}

// Whether any document in `frame`'s page loads files: an app's page without
// webSecurity, as in Electron.
bool LoadsFilesAnywhere(content::RenderFrameHost& frame) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(&frame);
  return contents != nullptr &&
         ElectronPage::FromWebContents(contents) != nullptr &&
         !contents->GetOrCreateWebPreferences().web_security_enabled;
}

// The session of a page in renderer process `process_id`, or nothing.
base::WeakPtr<ElectronSession> SessionInProcess(std::optional<int> process_id) {
  content::RenderProcessHost* process =
      process_id ? content::RenderProcessHost::FromID(*process_id) : nullptr;
  base::WeakPtr<ElectronSession> session;
  if (process != nullptr) {
    process->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
      if (!session) {
        session = SessionOf(content::WebContents::FromRenderFrameHost(frame));
      }
    });
  }
  return session;
}

// `session`, a page's, which lasts as long as its page's app.
SessionNow Always(base::WeakPtr<ElectronSession> session) {
  return base::BindRepeating(
      [](const base::WeakPtr<ElectronSession>& session) { return session; },
      std::move(session));
}

// The session of a worker's load: that of a page in its renderer process, where
// a page's own workers run, or else the first of the partition's running apps
// that `listens`. Two runs of an app share a partition, but not a page's
// process.
base::WeakPtr<ElectronSession> SessionOfWorker(
    std::optional<int> process_id,
    const WebViewPartition& partition,
    bool (ElectronSession::*listens)() const) {
  base::WeakPtr<ElectronSession> session = SessionInProcess(process_id);
  return session ? session : ElectronSessionIn(partition, listens);
}

// The same for a load of `scheme`: else the first that handles it.
base::WeakPtr<ElectronSession> SchemeSessionOfWorker(
    std::optional<int> process_id,
    const WebViewPartition& partition,
    const std::string& scheme) {
  base::WeakPtr<ElectronSession> session = SessionInProcess(process_id);
  return session ? session : ElectronSessionHandling(partition, scheme);
}

// Whether a page in renderer process `process_id` loads files from any
// document, as one without webSecurity does.
bool LoadsFilesInProcess(int process_id) {
  content::RenderProcessHost* process =
      content::RenderProcessHost::FromID(process_id);
  bool loads = false;
  if (process != nullptr) {
    process->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
      loads = loads || LoadsFilesAnywhere(*frame);
    });
  }
  return loads;
}

// What a loader does with a file: request. Only a document that may read files
// has a loader for them, so the others don't answer in its place.
enum class Files {
  // The app answers, as for any scheme it handles.
  kServed,
  // ERR_UNKNOWN_URL_SCHEME.
  kRefused,
  // The loader it stands in front of answers.
  kPassedOn,
};

// The loaders of one session's pages and workers: the app's for the schemes the
// session handles, and the network's, when it fronts the network, for the rest.
class ElectronURLLoaderFactory final
    : public network::SelfDeletingURLLoaderFactory {
 public:
  ElectronURLLoaderFactory(
      mojo::PendingReceiver<network::mojom::URLLoaderFactory> receiver,
      SessionNow session_now,
      mojo::PendingRemote<network::mojom::URLLoaderFactory> network,
      mojo::PendingReceiver<network::mojom::TrustedURLLoaderHeaderClient>
          headers,
      std::optional<std::string> window,
      ElectronFrame frame,
      bool main_frame,
      Files files,
      bool ends_with_its_app,
      base::SelfDeletingPassKey key)
      : network::SelfDeletingURLLoaderFactory(std::move(receiver), key),
        session_now_(std::move(session_now)),
        window_(std::move(window)),
        frame_(frame),
        main_frame_(main_frame),
        files_(files),
        ends_with_its_app_(ends_with_its_app) {
    if (network) {
      network_.Bind(std::move(network));
    }
    if (headers) {
      headers_ = base::MakeRefCounted<ElectronRequestHeaders>(
          std::move(headers), session_now_, window_, frame_, main_frame_);
    }
  }

  // network::mojom::URLLoaderFactory:
  void CreateLoaderAndStart(
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      int32_t request_id,
      uint32_t options,
      const network::ResourceRequest& request,
      mojo::PendingRemote<network::mojom::URLLoaderClient> client,
      const net::MutableNetworkTrafficAnnotationTag& traffic_annotation)
      override {
    // Looked up per request: an app handles schemes while it runs.
    const base::WeakPtr<ElectronSession> session = session_now_.Run();
    const bool handles = session && session->Handles(request.url.scheme());
    const bool passed_on =
        handles && request.url.SchemeIsFile() && files_ == Files::kPassedOn;
    if (request.url.SchemeIsFile() && files_ == Files::kRefused) {
      mojo::Remote<network::mojom::URLLoaderClient>(std::move(client))
          ->OnComplete(
              network::URLLoaderCompletionStatus(net::ERR_UNKNOWN_URL_SCHEME));
    } else if (handles && !passed_on) {
      ElectronURLLoader::Start(session, request, std::move(loader),
                               std::move(client));
    } else if (network_ && session && !passed_on &&
               session->ListensForWebRequests()) {
      mojo::PendingRemote<network::mojom::URLLoaderFactory> network;
      network_->Clone(network.InitWithNewPipeAndPassReceiver());
      StartElectronWebRequest(session, window_, frame_, main_frame_, request,
                              {.network = std::move(network),
                               .headers = headers_,
                               .request_id = request_id,
                               .options = options,
                               .loader = std::move(loader),
                               .client = std::move(client),
                               .traffic_annotation = traffic_annotation});
    } else if (network_ && (session || !ends_with_its_app_)) {
      network_->CreateLoaderAndStart(std::move(loader), request_id, options,
                                     request, std::move(client),
                                     traffic_annotation);
    } else {
      // The app unhandled the scheme after this page started, or went.
      mojo::Remote<network::mojom::URLLoaderClient>(std::move(client))
          ->OnComplete(network::URLLoaderCompletionStatus(
              session ? net::ERR_UNKNOWN_URL_SCHEME
                      : net::ERR_CONNECTION_CLOSED));
    }
  }

 private:
  ~ElectronURLLoaderFactory() override = default;

  const SessionNow session_now_;
  mojo::Remote<network::mojom::URLLoaderFactory> network_;
  // What `network_` asks about the headers of the requests webRequest's
  // listeners hear. None in front of a download's loader.
  scoped_refptr<ElectronRequestHeaders> headers_;
  // The desk window whose page loads through this, and its frame that does,
  // for webRequest's listeners: only what fronts the network has them.
  const std::optional<std::string> window_;
  const ElectronFrame frame_;
  const bool main_frame_;
  const Files files_;
  // Whether nothing loads once the app went, a page's case: its listeners may
  // have stopped a request. A worker may start before its app.
  const bool ends_with_its_app_;
};

// The loader of `scheme`.
mojo::PendingRemote<network::mojom::URLLoaderFactory> MakeFactory(
    const std::string& scheme,
    SessionNow session_now) {
  mojo::PendingRemote<network::mojom::URLLoaderFactory> remote;
  base::MakeSelfDeleting<ElectronURLLoaderFactory>(
      remote.InitWithNewPipeAndPassReceiver(), std::move(session_now),
      mojo::PendingRemote<network::mojom::URLLoaderFactory>(),
      mojo::PendingReceiver<network::mojom::TrustedURLLoaderHeaderClient>(),
      std::nullopt, ElectronFrame(), /*main_frame=*/false,
      scheme == url::kFileScheme ? Files::kServed : Files::kRefused,
      /*ends_with_its_app=*/true);
  return remote;
}

// `frame`, as webRequest's listeners hear of it.
ElectronFrame FrameOf(content::RenderFrameHost& frame) {
  return {.process = frame.GetProcess()->GetDeprecatedID(),
          .routing = frame.GetRoutingID()};
}

// A frame just made for a navigation is a main frame too, before it has the
// page.
bool IsMainFrame(content::RenderFrameHost& frame) {
  return frame.GetParentOrOuterDocument() == nullptr;
}

// The receiver for a new `*header_client`, when there may be one.
mojo::PendingReceiver<network::mojom::TrustedURLLoaderHeaderClient> HeadersFor(
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client) {
  return header_client ? header_client->InitWithNewPipeAndPassReceiver()
                       : mojo::PendingReceiver<
                             network::mojom::TrustedURLLoaderHeaderClient>();
}

network::mojom::ReferrerPolicy ReferrerPolicyOf(
    electron_wire::ReferrerPolicy policy) {
  switch (policy) {
    case electron_wire::ReferrerPolicy::kDefault:
      return network::mojom::ReferrerPolicy::kDefault;
    case electron_wire::ReferrerPolicy::kUnsafeUrl:
      return network::mojom::ReferrerPolicy::kAlways;
    case electron_wire::ReferrerPolicy::kNoReferrerWhenDowngrade:
      return network::mojom::ReferrerPolicy::kNoReferrerWhenDowngrade;
    case electron_wire::ReferrerPolicy::kNoReferrer:
      return network::mojom::ReferrerPolicy::kNever;
    case electron_wire::ReferrerPolicy::kOrigin:
      return network::mojom::ReferrerPolicy::kOrigin;
    case electron_wire::ReferrerPolicy::kStrictOriginWhenCrossOrigin:
      return network::mojom::ReferrerPolicy::kStrictOriginWhenCrossOrigin;
    case electron_wire::ReferrerPolicy::kSameOrigin:
      return network::mojom::ReferrerPolicy::kSameOrigin;
    case electron_wire::ReferrerPolicy::kStrictOrigin:
      return network::mojom::ReferrerPolicy::kStrictOrigin;
  }
  NOTREACHED();
}

}  // namespace

GuestLoadOptions ElectronGuestLoad(const ElectronLoadOptions& load) {
  // Content splits these at "\n", which no header here holds.
  std::string extra_headers;
  for (const auto& [name, value] : load.headers) {
    base::StrAppend(&extra_headers, {name, ": ", value, "\n"});
  }
  scoped_refptr<network::ResourceRequestBody> post_data;
  if (load.post_data.has_value()) {
    post_data = network::ResourceRequestBody::CreateFromCopyOfBytes(
        base::as_byte_span(*load.post_data));
  }
  return {.referrer = content::Referrer(load.referrer.GetAsReferrer(),
                                        ReferrerPolicyOf(load.referrer_policy)),
          .extra_headers = std::move(extra_headers),
          .post_data = std::move(post_data),
          .base_url_for_data_url = load.base_url_for_data_url};
}

mojo::PendingRemote<network::mojom::URLLoaderFactory>
ElectronNavigationLoaderFactory(const std::string& scheme,
                                content::FrameTreeNodeId frame) {
  base::WeakPtr<ElectronSession> session =
      SessionOf(content::WebContents::FromFrameTreeNodeId(frame));
  if (!session || !session->Handles(scheme)) {
    return {};
  }
  return MakeFactory(scheme, Always(std::move(session)));
}

namespace {

// AddElectronWorkerLoaderFactories, for a worker in renderer process
// `process_id`, if its loads name one.
void AddWorkerLoaderFactories(
    std::optional<int> process_id,
    content::StoragePartition& storage,
    content::ContentBrowserClient::NonNetworkURLLoaderFactoryMap* factories) {
  const std::optional<WebViewPartition> partition =
      ElectronPartitionOf(storage);
  if (!partition) {
    return;
  }
  // Content gives a file: loader only to a file: document's worker, and its
  // own reads any file, so it goes whether or not the app has one.
  const bool reads_files = factories->erase(url::kFileScheme) > 0;
  for (const std::string& scheme :
       ElectronLocalSchemesIn(*partition, reads_files)) {
    // Found again for each request: a service worker may start before its app
    // or outlive it.
    (*factories)[scheme] = MakeFactory(
        scheme, base::BindRepeating(&SchemeSessionOfWorker, process_id,
                                    *partition, scheme));
  }
}

// ProxyElectronWorkerLoads, as above.
void ProxyWorkerLoads(
    std::optional<int> process_id,
    content::StoragePartition& storage,
    network::URLLoaderFactoryBuilder& builder,
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client) {
  const std::optional<WebViewPartition> partition =
      ElectronPartitionOf(storage);
  if (!partition) {
    return;
  }
  // Found again for each request: a service worker may start before its app or
  // outlive it, and serve the next run's pages.
  auto [receiver, network] = builder.Append();
  base::MakeSelfDeleting<ElectronURLLoaderFactory>(
      std::move(receiver),
      base::BindRepeating(&SessionOfWorker, process_id, *partition,
                          &ElectronSession::ListensForWebRequests),
      std::move(network), HeadersFor(header_client),
      /*window=*/std::nullopt, ElectronFrame(), /*main_frame=*/false,
      process_id && LoadsFilesInProcess(*process_id) ? Files::kServed
                                                     : Files::kRefused,
      /*ends_with_its_app=*/false);
}

}  // namespace

void AddElectronSubresourceLoaderFactories(
    int render_process_id,
    int render_frame_id,
    content::ContentBrowserClient::NonNetworkURLLoaderFactoryMap* factories) {
  content::RenderFrameHost* frame =
      content::RenderFrameHost::FromID(render_process_id, render_frame_id);
  if (frame == nullptr) {
    // A worker's.
    content::RenderProcessHost* process =
        content::RenderProcessHost::FromID(render_process_id);
    if (process != nullptr) {
      AddWorkerLoaderFactories(render_process_id,
                               *process->GetStoragePartition(), factories);
    }
    return;
  }
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(frame);
  base::WeakPtr<ElectronSession> session = SessionOf(contents);
  if (!session) {
    return;
  }
  // Content gives a file: loader only to a document of file: origin. Without
  // webSecurity any document loads files, as in Electron.
  const bool reads_files =
      factories->contains(url::kFileScheme) || LoadsFilesAnywhere(*frame);
  for (const std::string& scheme : session->LocalSchemes(reads_files)) {
    // Replaces content's file: loader, which reads any file.
    (*factories)[scheme] = MakeFactory(scheme, Always(session));
  }
}

void AddElectronWorkerLoaderFactories(
    content::StoragePartition& storage,
    content::ContentBrowserClient::NonNetworkURLLoaderFactoryMap* factories) {
  AddWorkerLoaderFactories(std::nullopt, storage, factories);
}

void ProxyElectronNetworkLoads(
    content::RenderFrameHost* frame,
    int render_process_id,
    bool is_for_network_service,
    network::URLLoaderFactoryBuilder& builder,
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client) {
  if (frame == nullptr) {
    // A worker's. A service worker's script, fetched before its process
    // starts, comes through ProxyElectronWorkerLoads instead.
    content::RenderProcessHost* process =
        content::RenderProcessHost::FromID(render_process_id);
    if (process != nullptr) {
      ProxyWorkerLoads(render_process_id, *process->GetStoragePartition(),
                       builder, header_client);
    }
    return;
  }
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(frame);
  if (contents == nullptr ||
      ElectronPage::FromWebContents(contents) == nullptr) {
    return;
  }
  // Every load of the page, whether or not the app handles http or https
  // or listens for its requests yet: it may start to. Also when the app has
  // gone, which ends them.
  base::WeakPtr<ElectronSession> session = SessionOf(contents);
  const WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  Files files = Files::kPassedOn;
  if (is_for_network_service) {
    // A page that loads files anywhere starts its file: workers through this.
    files = LoadsFilesAnywhere(*frame) ? Files::kServed : Files::kRefused;
  }
  auto [receiver, network] = builder.Append();
  base::MakeSelfDeleting<ElectronURLLoaderFactory>(
      std::move(receiver), Always(std::move(session)), std::move(network),
      HeadersFor(header_client),
      guest ? std::optional(guest->window_id()) : std::nullopt, FrameOf(*frame),
      IsMainFrame(*frame), files, /*ends_with_its_app=*/true);
}

void ProxyElectronWorkerLoads(
    content::StoragePartition& storage,
    network::URLLoaderFactoryBuilder& builder,
    mojo::PendingRemote<network::mojom::TrustedURLLoaderHeaderClient>*
        header_client) {
  ProxyWorkerLoads(std::nullopt, storage, builder, header_client);
}

bool ListensForElectronWebSockets(content::RenderFrameHost* frame) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(frame);
  if (contents == nullptr ||
      ElectronPage::FromWebContents(contents) == nullptr) {
    return false;
  }
  // Once its app went, the page's fail there.
  const base::WeakPtr<ElectronSession> session = SessionOf(contents);
  return !session || session->ListensForWebRequests();
}

void OpenElectronWebSocket(
    content::RenderFrameHost& frame,
    content::ContentBrowserClient::WebSocketFactory factory,
    const GURL& url,
    const std::optional<std::string>& user_agent,
    mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> page,
    mojo::PendingRemote<network::mojom::TrustedHeaderClient>) {
  // Chrome's own header client gives way: the network asks one, and the app's
  // listeners are to hear it.
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(&frame);
  const WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  StartElectronWebSocket(
      SessionOf(contents),
      guest ? std::optional(guest->window_id()) : std::nullopt, FrameOf(frame),
      IsMainFrame(frame), std::move(factory), url, user_agent, std::move(page));
}

bool MayElectronPageLoad(content::WebContents* guest, const GURL& url) {
  base::WeakPtr<ElectronSession> session = SessionOf(guest);
  return session && session->Handles(url.scheme());
}

}  // namespace domicile
