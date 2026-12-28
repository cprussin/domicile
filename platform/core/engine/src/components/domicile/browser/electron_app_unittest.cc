// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_app.h"

#include <limits>
#include <map>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

#include "base/containers/span.h"
#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/json/json_writer.h"
#include "base/memory/raw_ref.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/test/bind.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "components/domicile/browser/browser_window_listing.h"
#include "components/domicile/browser/electron_cert_verifier.h"
#include "components/domicile/browser/electron_downloads.h"
#include "components/domicile/browser/electron_proxy.h"
#include "components/domicile/browser/electron_ssl_config.h"
#include "components/domicile/browser/electron_web_request.h"
#include "components/domicile/browser/electron_web_socket.h"
#include "components/download/public/common/mock_download_item.h"
#include "crypto/keypair.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "mojo/public/cpp/system/data_pipe.h"
#include "net/base/ip_endpoint.h"
#include "net/base/net_errors.h"
#include "net/cert/cert_status_flags.h"
#include "net/cert/cert_verifier.h"
#include "net/cert/cert_verify_result.h"
#include "net/cert/x509_certificate.h"
#include "net/cert/x509_util.h"
#include "net/http/http_request_headers.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_util.h"
#include "net/http/http_version.h"
#include "net/log/net_log_source.h"
#include "net/proxy_resolution/proxy_config.h"
#include "net/proxy_resolution/proxy_config_with_annotation.h"
#include "net/traffic_annotation/network_traffic_annotation_test_helper.h"
#include "net/url_request/redirect_info.h"
#include "services/network/public/cpp/http_request_headers_update_params.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/resource_request_body.h"
#include "services/network/public/cpp/url_loader_completion_status.h"
#include "services/network/public/mojom/cert_verifier_service.mojom.h"
#include "services/network/public/mojom/early_hints.mojom.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/mojom/proxy_config_with_annotation.mojom.h"
#include "services/network/public/mojom/url_loader.mojom.h"
#include "services/network/public/mojom/url_loader_factory.mojom.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "services/network/public/mojom/websocket.mojom.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

constexpr char kHello[] =
    R"({"type":"hello","version":1,"app_id":"com.anthropic.Claude",)"
    R"("partition":"persist:electron-claude","electron_version":"45.2.1",)"
    R"("resources_path":"/opt/Claude/resources"})";

// A held page that says when it is destroyed, as a denied window closes.
class FakeHeldPage final : public ElectronHeldPage {
 public:
  explicit FakeHeldPage(std::string name, std::vector<std::string>& calls)
      : name_(std::move(name)), calls_(calls) {}
  ~FakeHeldPage() override { calls_->push_back("destroy held " + name_); }
  const std::string& name() const { return name_; }

 private:
  const std::string name_;
  const raw_ref<std::vector<std::string>> calls_;
};

// A watch whose workers are the ones it was made with.
class FakeServiceWorkerWatch final : public ElectronServiceWorkerWatch {
 public:
  explicit FakeServiceWorkerWatch(
      std::vector<ElectronRunningServiceWorker> running)
      : running_(std::move(running)) {}
  std::vector<ElectronRunningServiceWorker> Running() const override {
    return running_;
  }

 private:
  const std::vector<ElectronRunningServiceWorker> running_;
};

// What a load carries, as FakeDesk writes it down.
std::string Carried(const ElectronLoadOptions& load) {
  return (load.post_data.has_value() ? " posting " + *load.post_data : "") +
         (load.base_url_for_data_url.is_empty()
              ? ""
              : " based on " + load.base_url_for_data_url.spec());
}

// A desk that numbers its windows from 10 and writes down each call.
class FakeDesk final : public ElectronDesk {
 public:
  void RegisterSchemes(std::vector<ElectronScheme> schemes,
                       base::OnceClosure done) override {
    registering = std::move(schemes);
    registered = std::move(done);
  }
  std::optional<std::string> Adopt(std::unique_ptr<ElectronHeldPage> held_page,
                                   ElectronWindowPage page) override {
    if (!has_shell) {
      return std::nullopt;
    }
    calls.push_back(
        "adopt " + static_cast<FakeHeldPage&>(*held_page).name() + " as " +
        page.app_id + (page.preload.empty() ? "" : " with " + page.preload) +
        (page.title.empty() ? "" : " titled " + page.title) +
        (page.hidden ? " hidden" : "") +
        (page.user_agent.empty() ? "" : " as agent " + page.user_agent) +
        (page.web_security ? "" : " without web security") +
        (page.javascript ? "" : " without scripts") +
        (page.context_isolation ? "" : " in its page's world"));
    adopted.push_back(std::move(held_page));
    const std::string id = base::NumberToString(next_id++);
    pages.emplace(id, std::move(page.calls));
    sessions.emplace(id, std::move(page.session));
    return id;
  }
  std::optional<std::string> Open(const GURL& url,
                                  const ElectronLoadOptions& load,
                                  const std::optional<ElectronHistory>& history,
                                  const WebViewPartition& partition,
                                  bool view,
                                  ElectronWindowPage page) override {
    if (!has_shell) {
      return std::nullopt;
    }
    calls.push_back(
        std::string(view ? "open view " : "open ") + url.spec() + " as " +
        page.app_id + (page.preload.empty() ? "" : " with " + page.preload) +
        (page.arguments.empty()
             ? ""
             : " with arguments " + base::JoinString(page.arguments, " ")) +
        (page.node.has_value() ? " with node" : "") +
        (page.title.empty() ? "" : " titled " + page.title) +
        (page.hidden ? " hidden" : "") +
        (history.has_value()
             ? " restoring " + base::NumberToString(history->entries.size()) +
                   " entries at " + base::NumberToString(history->index)
             : "") +
        (page.user_agent.empty() ? "" : " as agent " + page.user_agent) +
        (page.web_security ? "" : " without web security") +
        (page.javascript ? "" : " without scripts") +
        (page.context_isolation ? "" : " in its page's world") +
        (page.blink_features.on.empty()
             ? ""
             : " with " + base::JoinString(page.blink_features.on, ",")) +
        (page.blink_features.off.empty()
             ? ""
             : " without " + base::JoinString(page.blink_features.off, ",")) +
        Carried(load));
    const std::string id = base::NumberToString(next_id++);
    pages.emplace(id, std::move(page.calls));
    partitions.emplace(id, partition);
    sessions.emplace(id, std::move(page.session));
    return id;
  }
  void Load(const std::string& id,
            const GURL& url,
            const ElectronLoadOptions& load) override {
    calls.push_back("load " + id + " " + url.spec() + Carried(load));
  }
  void Focus(const std::string& id) override { calls.push_back("focus " + id); }
  void GoToIndex(const std::string& id, int index) override {
    calls.push_back("go " + id + " " + base::NumberToString(index));
  }
  void ClearHistory(const std::string& id) override {
    calls.push_back("clear history " + id);
  }
  void RemoveHistoryEntry(const std::string& id, int index) override {
    calls.push_back("remove entry " + id + " " + base::NumberToString(index));
  }
  void Edit(const std::string& id, ElectronEditCommand command) override {
    calls.push_back("edit " + id + " " +
                    base::NumberToString(static_cast<int>(command)));
  }
  void Replace(const std::string& id,
               const std::string& text,
               bool misspelling) override {
    calls.push_back(
        std::string(misspelling ? "replace misspelling " : "replace ") + id +
        " " + text);
  }
  void FindInPage(const std::string& id,
                  const ElectronFindInPage& find) override {
    calls.push_back("find " + id + " " + base::NumberToString(find.request) +
                    " " + find.text);
  }
  void StopFindInPage(const std::string& id,
                      ElectronStopFindAction action) override {
    calls.push_back("stop find " + id + " " +
                    base::NumberToString(static_cast<int>(action)));
  }
  void DownloadUrl(const std::string& id,
                   const GURL& url,
                   const ElectronHeaders& headers) override {
    std::string call = "download " + id + " " + url.spec();
    for (const auto& [name, value] : headers) {
      call += " " + name + "=" + value;
    }
    calls.push_back(std::move(call));
  }
  void SetTitle(const std::string& id, const std::string& title) override {
    calls.push_back("title " + id + " " + title);
  }
  void SetHidden(const std::string& id, bool hidden) override {
    calls.push_back(std::string(hidden ? "hide " : "show ") + id);
  }
  void SetWindowState(const std::string& id,
                      ElectronWindowState state) override {
    calls.push_back(base::StrCat(
        {"state of ", id, state.maximized ? " max" : "",
         state.minimized ? " min" : "", state.fullscreen ? " full" : ""}));
  }
  void SetUrgent(const std::string& id, bool urgent) override {
    calls.push_back(std::string(urgent ? "urgent " : "not urgent ") + id);
  }
  void SetIgnoresPointer(const std::string& id, bool ignores) override {
    calls.push_back(std::string(ignores ? "pointer through " : "pointer in ") +
                    id);
  }
  void SetShape(const std::string& id,
                const std::vector<ElectronShapeRect>& rects) override {
    std::string line = "shape " + id;
    for (const ElectronShapeRect& rect : rects) {
      line += base::StrCat({" ", base::NumberToString(rect.x), ",",
                            base::NumberToString(rect.y), " ",
                            base::NumberToString(rect.width), "x",
                            base::NumberToString(rect.height)});
    }
    calls.push_back(line);
  }
  void AskToClose(const std::string& id) override {
    calls.push_back("ask to close " + id);
  }
  void Close(const std::string& id) override { calls.push_back("close " + id); }
  void SetViews(const std::string& id,
                std::vector<ElectronDeskView> views) override {
    calls.push_back("set views of " + id);
    held[id] = std::move(views);
  }
  void SetMenuBar(const std::string& id, ElectronDeskMenuBar bar) override {
    calls.push_back("set menu bar of " + id);
    menu_bars[id] = std::move(bar);
  }
  void ShowMessageBox(
      const std::string& id,
      ElectronDeskMessageBox box,
      base::OnceCallback<void(int response, bool checkbox_checked)> answered)
      override {
    calls.push_back("show message box over " + id);
    message_boxes.push_back(
        {.id = id, .box = std::move(box), .answered = std::move(answered)});
  }
  void CloseMessageBox(const std::string& id, int box) override {
    calls.push_back("close message box " + base::NumberToString(box) +
                    " over " + id);
  }
  void ShowPopupMenu(const std::string& id,
                     ElectronDeskPopupMenu menu,
                     base::OnceCallback<void(int)> closed) override {
    calls.push_back("popup over " + id);
    popups.push_back(
        {.id = id, .menu = std::move(menu), .closed = std::move(closed)});
  }
  void ClosePopupMenu(const std::string& id) override {
    calls.push_back("close popup over " + id);
  }
  void SendToPage(const std::string& id,
                  const std::string& channel,
                  const std::string& args_json,
                  const std::optional<ElectronFrame>& frame) override {
    calls.push_back("send " + id +
                    (frame.has_value()
                         ? "'s frame " + base::NumberToString(frame->routing)
                         : std::string()) +
                    " " + channel + " " + args_json);
  }
  void ExecuteJavaScript(const std::string& id,
                         const std::string& code,
                         bool user_gesture,
                         ElectronPageAnswer done) override {
    calls.push_back("run " + id + " " + code +
                    (user_gesture ? " with a gesture" : ""));
    ran.push_back(std::move(done));
  }
  void PostToPage(const std::string& id,
                  const std::string& channel,
                  const std::string& message_json,
                  const std::vector<std::string>& ports) override {
    std::string line = "post " + id + " " + channel + " " + message_json;
    for (const std::string& port : ports) {
      line += " " + port;
    }
    calls.push_back(line);
  }
  void PostToPort(const std::string& id,
                  const std::string& port,
                  const std::string& data_json) override {
    calls.push_back("port " + id + " " + port + " " + data_json);
  }
  void ClosePort(const std::string& id, const std::string& port) override {
    calls.push_back("close port " + id + " " + port);
  }
  void SetUserAgent(const std::string& id,
                    const std::string& user_agent) override {
    calls.push_back("user agent " + id + " " + user_agent);
  }
  void CallPage(const std::string& id,
                ElectronPageMethod method,
                ElectronPageAnswer done) override {
    calls.push_back("page call " + id);
    page_methods.push_back(std::move(method));
    page_answers.push_back(std::move(done));
  }
  std::optional<std::string> AskPage(const std::string& id,
                                     ElectronPageAction action) override {
    asked.emplace_back(id, std::move(action));
    return page_refusal;
  }
  void GetCookies(
      const WebViewPartition& partition,
      const std::optional<GURL>& url,
      base::OnceCallback<void(std::vector<ElectronCookie>)> done) override {
    calls.push_back("get cookies in " + partition.name +
                    (url.has_value() ? " for " + url->spec() : ""));
    std::move(done).Run(cookies);
  }
  void SetCookie(
      const WebViewPartition& partition,
      const ElectronCookieDetails& details,
      base::OnceCallback<void(std::optional<std::string>)> done) override {
    calls.push_back("set cookie " + details.name + " in " + partition.name);
    std::move(done).Run(cookie_refusal);
  }
  void RemoveCookie(const WebViewPartition& partition,
                    const GURL& url,
                    const std::string& name,
                    base::OnceClosure done) override {
    calls.push_back("remove cookie " + name + " for " + url.spec());
    std::move(done).Run();
  }
  void FlushCookies(const WebViewPartition& partition,
                    base::OnceClosure done) override {
    calls.push_back("flush cookies in " + partition.name);
    std::move(done).Run();
  }
  std::unique_ptr<ElectronCookieWatch> WatchCookies(
      const WebViewPartition& partition,
      base::RepeatingCallback<void(const ElectronCookieChange& change)> changed)
      override {
    calls.push_back("watch cookies in " + partition.name);
    cookie_changed = std::move(changed);
    return std::make_unique<ElectronCookieWatch>();
  }
  void ClearStorage(const WebViewPartition& partition,
                    const ElectronClearStorage& clear,
                    base::OnceClosure done) override {
    calls.push_back("clear storage in " + partition.name);
    waiting = std::move(done);
  }
  void ClearCache(const WebViewPartition& partition,
                  base::OnceClosure done) override {
    calls.push_back("clear cache in " + partition.name);
    std::move(done).Run();
  }
  void EndSession(const WebViewPartition& partition) override {
    calls.push_back("end session " + partition.name +
                    (partition.persist ? "" : " in memory"));
  }
  void RunNetworkCall(
      const WebViewPartition& partition,
      const ElectronNetworkCall& call,
      base::OnceCallback<void(base::expected<base::Value, std::string>)> done)
      override {
    calls.push_back("network call " + base::NumberToString(call.index()) +
                    " in " + partition.name);
    std::move(done).Run(base::Value("done"));
  }
  std::unique_ptr<ElectronServiceWorkerWatch> WatchServiceWorkers(
      const WebViewPartition& partition,
      base::RepeatingCallback<void(const ElectronServiceWorkerChange& change)>
          changed) override {
    calls.push_back("watch service workers in " + partition.name);
    service_worker_changed = std::move(changed);
    return std::make_unique<FakeServiceWorkerWatch>(running_workers);
  }
  void CertificateChecksChanged(const WebViewPartition& partition) override {
    calls.push_back("forget certificate results in " + partition.name);
  }
  void SessionStarted(const WebViewPartition& partition) override {
    started.push_back(partition.name);
  }
  void ProxyChanged(const WebViewPartition& partition,
                    base::OnceClosure done) override {
    calls.push_back("change the proxy in " + partition.name);
    std::move(done).Run();
  }
  void SslConfigChanged(const WebViewPartition& partition) override {
    calls.push_back("change the TLS in " + partition.name);
  }

  bool has_shell = true;
  // The partition of each session as it started, oldest first.
  std::vector<std::string> started;
  // What AskPage was asked, by window id, oldest first, and why it refuses.
  std::vector<std::pair<std::string, ElectronPageAction>> asked;
  std::optional<std::string> page_refusal;
  // What each window's page may call, by id.
  std::map<std::string, ElectronPageCalls> pages;
  // What the last WatchCookies was told to call.
  base::RepeatingCallback<void(const ElectronCookieChange& change)>
      cookie_changed;
  // What the last WatchServiceWorkers was told to call, and the workers its
  // watches say are running.
  base::RepeatingCallback<void(const ElectronServiceWorkerChange& change)>
      service_worker_changed;
  std::vector<ElectronRunningServiceWorker> running_workers;
  // Each window's partition and session, by id.
  std::map<std::string, WebViewPartition> partitions;
  std::map<std::string, base::WeakPtr<ElectronSession>> sessions;
  int next_id = 10;
  // The schemes an app asked for last, and what says they are registered.
  std::vector<ElectronScheme> registering;
  base::OnceClosure registered;
  std::vector<std::string> calls;
  // The views each window holds, by id, as SetViews last set them.
  std::map<std::string, std::vector<ElectronDeskView>> held;
  std::map<std::string, ElectronDeskMenuBar> menu_bars;
  // The message boxes asked, oldest first, each with its answer.
  struct AskedBox {
    std::string id;
    ElectronDeskMessageBox box;
    base::OnceCallback<void(int, bool)> answered;
  };
  std::vector<AskedBox> message_boxes;
  struct ShownPopup {
    std::string id;
    ElectronDeskPopupMenu menu;
    base::OnceCallback<void(int)> closed;
  };
  std::vector<ShownPopup> popups;
  // What GetCookies finds and why SetCookie fails, when it does.
  std::vector<ElectronCookie> cookies;
  std::optional<std::string> cookie_refusal;
  // Each ExecuteJavaScript's answer, oldest first.
  std::vector<ElectronPageAnswer> ran;
  // Each CallPage's method and answer, oldest first.
  std::vector<ElectronPageMethod> page_methods;
  std::vector<ElectronPageAnswer> page_answers;
  // A ClearStorage that has not finished.
  base::OnceClosure waiting;
  // The held pages Adopt made windows of. Last, as each writes to `calls` as
  // it goes.
  std::vector<std::unique_ptr<ElectronHeldPage>> adopted;
};

class ElectronAppTest : public testing::Test {
 protected:
  ElectronAppTest()
      : app_(std::in_place,
             desk_,
             base::BindRepeating(
                 [](std::vector<std::string>* sent, std::string line) {
                   sent->push_back(std::move(line));
                 },
                 &sent_),
             ElectronEngineInfo{.user_agent = "Mozilla/5.0 Chrome/160.0.0.0",
                                .chrome_version = "160.0.8155.0"}) {}

  // Says hello and forgets the reply.
  void Hello() {
    app_->Take(kHello);
    sent_.clear();
  }

  FakeDesk desk_;
  std::vector<std::string> sent_;
  std::optional<ElectronApp> app_;
};

using Lines = std::vector<std::string>;

TEST_F(ElectronAppTest, HelloIsAnsweredReady) {
  app_->Take(kHello);

  EXPECT_EQ(sent_, Lines{"{\"chrome_version\":\"160.0.8155.0\","
                         "\"type\":\"ready\",\"user_agent\":"
                         "\"Mozilla/5.0 Chrome/160.0.0.0\"}\n"});
}

TEST_F(ElectronAppTest, ItsLinesWaitUntilItsSchemesAreRegistered) {
  app_->Take(kHello);

  app_->Take(R"({"type":"register_schemes","schemes":[)"
             R"({"scheme":"app","privileges":["standard","secure"]}]})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"app"})");
  app_->Take(R"({"type":"open_window","window":1,"url":"app://notes/"})");

  EXPECT_EQ(desk_.registering,
            (std::vector<ElectronScheme>{
                {.scheme = "app", .standard = true, .secure = true}}));
  EXPECT_TRUE(desk_.calls.empty());

  std::move(desk_.registered).Run();

  EXPECT_FALSE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, ALineHeldBehindOneRegistrationWaitsForTheNext) {
  app_->Take(kHello);
  app_->Take(R"({"type":"register_schemes","schemes":[)"
             R"({"scheme":"app","privileges":[]}]})");
  app_->Take(R"({"type":"register_schemes","schemes":[)"
             R"({"scheme":"media","privileges":[]}]})");
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");

  std::move(desk_.registered).Run();

  EXPECT_EQ(desk_.registering,
            std::vector<ElectronScheme>{{.scheme = "media"}});
  EXPECT_TRUE(desk_.calls.empty());

  std::move(desk_.registered).Run();

  EXPECT_FALSE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, NothingOpensBeforeHello) {
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"refused\","
                         "\"why\":\"an app says hello first\"}\n"});
  EXPECT_TRUE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, AppSaysHelloOnce) {
  Hello();

  app_->Take(kHello);

  EXPECT_EQ(sent_, Lines{"{\"type\":\"refused\","
                         "\"why\":\"this app already said hello\"}\n"});
}

TEST_F(ElectronAppTest, ABadLineIsRefusedAndTheAppKeepsGoing) {
  Hello();

  app_->Take("nonsense");
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");

  EXPECT_EQ(sent_, (Lines{"{\"type\":\"refused\","
                          "\"why\":\"a request must be a JSON object\"}\n",
                          "{\"type\":\"window_opened\",\"window\":1}\n"}));
}

TEST_F(ElectronAppTest, APageCallWithNoWindowIsRefused) {
  Hello();

  app_->Take(R"({"type":"page_call","call":1})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"refused\","
                         "\"why\":\"page_call: has no `window`\"}\n"});
}

TEST_F(ElectronAppTest, AWindowOpensAsAnAppWindowOfTheApp) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");

  EXPECT_EQ(desk_.calls, Lines{"open https://a.test/ as com.anthropic.Claude"});
  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_opened\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, AnUnsafeUrlIsRefusedAsItsWindows) {
  Hello();

  app_->Take(R"({"type":"open_window","window":2,"url":"chrome://x"})");

  EXPECT_EQ(sent_,
            Lines{"{\"type\":\"window_refused\",\"why\":\"chrome: "
                  "URLs do not open in an app window\",\"window\":2}\n"});
  EXPECT_TRUE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, WithNoShellAWindowIsRefused) {
  Hello();
  desk_.has_shell = false;

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_refused\",\"why\":\"there is "
                         "no shell to open it in\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, ANumberInUseIsRefused) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://b.test/"})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_refused\",\"why\":\"window 1 "
                         "is already open\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, RequestsReachTheDesksWindow) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  desk_.calls.clear();

  app_->Take(R"({"type":"load_url","window":1,"url":"https://a.test/x"})");
  app_->Take(R"({"type":"focus_window","window":1,"focused":false})");
  app_->Take(R"({"type":"close_window","window":1})");
  app_->Take(R"({"type":"destroy_window","window":1})");

  EXPECT_EQ(desk_.calls, (Lines{"load 10 https://a.test/x", "focus 10",
                                "ask to close 10", "close 10"}));
}

TEST_F(ElectronAppTest, ALoadsOptionsReachTheDesk) {
  Hello();
  desk_.calls.clear();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("load":{"post_data":"YT0x"}})");
  app_->Take(R"({"type":"load_url","window":1,"url":"data:text/html,b",)"
             R"("load":{"base_url_for_data_url":"https://b.test/"}})");

  EXPECT_EQ(desk_.calls,
            (Lines{"open https://a.test/ as com.anthropic.Claude posting a=1",
                   "load 10 data:text/html,b based on https://b.test/"}));
}

TEST_F(ElectronAppTest, ABaseOfASchemeTheAppDoesNotHandleIsRefused) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"load_url","window":1,"url":"data:text/html,b",)"
             R"("load":{"base_url_for_data_url":"file:///home/a/"}})");

  EXPECT_EQ(desk_.calls, Lines{});
  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_refused\",\"why\":\"file: URLs "
                         "open once the app handles file:\",\"window\":1}\n"});
}

// Claude Desktop focuses its page while it still thinks it has the keyboard.
// Asked just after the user picked another tab in its group, before the app
// heard so, the request would take the window back.
TEST_F(ElectronAppTest, AFocusRequestForAKeyboardAlreadyLostIsRefused) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  desk_.pages.at("10").state.Run(ElectronPageState{.focused = true});
  desk_.pages.at("10").state.Run(ElectronPageState{.focused = false});
  desk_.calls.clear();

  app_->Take(R"({"type":"focus_window","window":1,"focused":true})");

  EXPECT_TRUE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, AnAppWithTheKeyboardMovesItBetweenItsWindows) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  desk_.pages.at("11").state.Run(ElectronPageState{.focused = true});
  desk_.calls.clear();

  // The app has not heard yet that window 2 took the keyboard from window 1.
  app_->Take(R"({"type":"focus_window","window":1,"focused":true})");

  EXPECT_EQ(desk_.calls, Lines{"focus 10"});
}

// As a tray click shows the window of an app that knows it is in the
// background.
TEST_F(ElectronAppTest, AnAppThatHeardItLostTheKeyboardMayAskForIt) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  desk_.pages.at("10").state.Run(ElectronPageState{.focused = true});
  desk_.pages.at("10").state.Run(ElectronPageState{.focused = false});
  desk_.calls.clear();

  app_->Take(R"({"type":"focus_window","window":1,"focused":false})");

  EXPECT_EQ(desk_.calls, Lines{"focus 10"});
}

TEST_F(ElectronAppTest, ARequestForAWindowNotOpenIsRefused) {
  Hello();

  app_->Take(R"({"type":"focus_window","window":4,"focused":false})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_refused\",\"why\":\"window 4 "
                         "is not open\",\"window\":4}\n"});
  EXPECT_TRUE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, TitlesAreReportedWhenTheyChange) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();

  app_->Listed({{.id = "10", .title = "Claude"}, {.id = "3", .title = "x"}});
  app_->Listed({{.id = "10", .title = "Claude"}});

  EXPECT_EQ(sent_, Lines{"{\"title\":\"Claude\",\"type\":\"title_changed\","
                         "\"window\":1}\n"});
}

TEST_F(ElectronAppTest, AWindowGoneFromTheListIsClosed) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();

  app_->Listed({});
  app_->Take(R"({"type":"focus_window","window":1,"focused":false})");

  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_closed\",\"window\":1}\n",
                   "{\"type\":\"window_refused\",\"why\":\"window 1 is not "
                   "open\",\"window\":1}\n"}));
}

TEST_F(ElectronAppTest, OnlyItsOwnWindowsLoadsAreReported) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();

  app_->Loaded("10");
  app_->Loaded("11");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_loaded\",\"window\":2}\n"});
}

TEST_F(ElectronAppTest, OnlyItsOwnWindowsDomReadiesAreReported) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();

  app_->DomReady("10");
  app_->DomReady("11");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_dom_ready\",\"window\":2}\n"});
}

TEST_F(ElectronAppTest, AnAppThatGoesClosesItsWindows) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://b.test/"})");
  desk_.calls.clear();

  app_.reset();

  EXPECT_EQ(desk_.calls,
            (Lines{"close 10", "close 11", "end session electron-claude"}));
}

TEST_F(ElectronAppTest, AnAppThatGoesEndsItsSessions) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("session":"private"})");
  app_->Take(R"({"type":"session_call","call":1,"session":"persist:kept",)"
             R"("method":"clear_cache"})");
  desk_.calls.clear();

  app_.reset();

  EXPECT_EQ(desk_.calls,
            (Lines{"close 10", "end session electron-claude:kept",
                   "end session electron-claude:private in memory"}));
}

TEST_F(ElectronAppTest, AWindowsPreloadReachesTheDesk) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("preload":"window.x = 1"})");

  EXPECT_EQ(desk_.calls, Lines{"open https://a.test/ as com.anthropic.Claude "
                               "with window.x = 1"});
}

TEST_F(ElectronAppTest, AWindowsArgumentsReachTheDesk) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("arguments":["--a=1","--b"]})");

  EXPECT_EQ(desk_.calls, Lines{"open https://a.test/ as com.anthropic.Claude "
                               "with arguments --a=1 --b"});
}

TEST_F(ElectronAppTest, AWindowsNodeReachesTheDesk) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("node":{"preloads":["/a/preload.js"]}})");

  EXPECT_EQ(desk_.calls,
            Lines{"open https://a.test/ as com.anthropic.Claude with node"});
}

using Answer = std::optional<base::expected<base::Value, std::string>>;

// Writes an invoke's answer to `answer`.
ElectronAnswer Into(Answer& answer) {
  return base::BindOnce(
      [](Answer* answer, base::expected<base::Value, std::string> given) {
        *answer = std::move(given);
      },
      &answer);
}

base::ListValue OneAndA() {
  base::ListValue args;
  args.Append(1);
  args.Append("a");
  return args;
}

TEST_F(ElectronAppTest, AViewOpensAsAViewOfTheApp) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("view":true})");

  EXPECT_EQ(desk_.calls,
            Lines{"open view https://a.test/ as com.anthropic.Claude"});
  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_opened\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, AWindowHoldsTheViewsTheAppPlaces) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();

  app_->Take(
      R"({"type":"set_views","window":1,"views":[)"
      R"({"window":3,"x":0,"y":40,"width":800,"height":560},)"
      R"({"window":2,"x":1,"y":2,"width":3,"height":4,"hidden":true}]})");

  EXPECT_TRUE(sent_.empty());
  EXPECT_EQ(desk_.held.at("10"),
            (std::vector<ElectronDeskView>{
                {.id = "12", .x = 0, .y = 40, .width = 800, .height = 560},
                {.id = "11",
                 .x = 1,
                 .y = 2,
                 .width = 3,
                 .height = 4,
                 .hidden = true}}));
}

TEST_F(ElectronAppTest, AWindowHasTheMenuBarTheAppSets) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();

  app_->Take(R"({"type":"set_menu_bar","window":1,"visible":false,)"
             R"("auto_hide":true,"menu":[{"id":1,"type":"normal",)"
             R"("label":"Quit","enabled":true,"visible":true,)"
             R"("checked":false}]})");
  app_->Take(R"({"type":"set_menu_bar","window":2,"visible":true,)"
             R"("auto_hide":false,"menu":null})");
  app_->Take(R"({"type":"set_menu_bar","window":9,"visible":true,)"
             R"("auto_hide":false,"menu":null})");

  EXPECT_EQ(desk_.menu_bars.at("10"),
            (ElectronDeskMenuBar{
                .menu = R"([{"checked":false,"enabled":true,"id":1,)"
                        R"("label":"Quit","type":"normal","visible":true}])",
                .visible = false,
                .auto_hide = true}));
  EXPECT_FALSE(desk_.menu_bars.contains("11"));
  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                   "view, and only a window has a menu bar\",\"window\":2}\n",
                   "{\"type\":\"window_refused\",\"why\":\"window 9 is not "
                   "open\",\"window\":9}\n"}));
}

TEST_F(ElectronAppTest, AClickOnTheMenuBarReachesTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();

  page.menu_clicked.Run(7);
  EXPECT_EQ(sent_, Lines{"{\"command\":7,\"type\":\"menu_clicked\","
                         "\"window\":3}\n"});

  // A click that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.menu_clicked.Run(8);
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, AWindowStateGoesToTheDeskAndTheShellsBackToTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":4,"url":"https://a.test/",)"
             R"("view":true})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"set_window_state","window":3,"maximized":true,)"
             R"("minimized":false,"fullscreen":true})");
  app_->Take(R"({"type":"set_window_state","window":4,"maximized":true,)"
             R"("minimized":false,"fullscreen":false})");
  page.window_state.Run({.fullscreen = true});

  EXPECT_EQ(desk_.calls, Lines{"state of 10 max full"});
  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_refused\",\"why\":\"window 4 is a "
                   "view, and only a window has a window state\","
                   "\"window\":4}\n",
                   "{\"fullscreen\":true,\"maximized\":false,"
                   "\"minimized\":false,\"type\":\"window_state\","
                   "\"window\":3}\n"}));

  // A change that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.window_state.Run({});
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, TheUserClosingAWindowAsksTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  desk_.calls.clear();

  page.close_asked.Run();
  EXPECT_EQ(sent_, Lines{"{\"type\":\"close_asked\",\"window\":3}\n"});
  // Only the app closes it.
  EXPECT_TRUE(desk_.calls.empty());

  // A close that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.close_asked.Run();
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APagesStateReachesTheAppAndItsHistoryMoves) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  desk_.calls.clear();

  page.state.Run(
      ElectronPageState{.entries = {{.url = "https://a.test/", .title = "A"}},
                        .index = 0,
                        .focused = true,
                        .pid = 5});
  EXPECT_EQ(sent_, Lines{"{\"entries\":[{\"title\":"
                         "\"A\",\"url\":\"https://a.test/\"}],\"focused\":"
                         "true,\"frame_token\":\"\",\"index\":0,"
                         "\"loading\":false,\"pid\":5,\"process_id\":0,"
                         "\"routing_id\":0,\"type\":\"page_state\","
                         "\"waiting\":false,\"window\":3}\n"});

  app_->Take(R"({"type":"go_to_index","window":3,"index":0})");
  app_->Take(R"({"type":"clear_history","window":3})");
  EXPECT_EQ(desk_.calls, (Lines{"go 10 0", "clear history 10"}));

  // A change that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.state.Run(ElectronPageState{});
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, AHistoryEntryIsRemovedAndAHistoryRestored) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/2",)"
             R"("history":{"entries":[{"url":"https://a.test/1","title":"1"},)"
             R"({"url":"https://a.test/2","title":"2"}],"index":1}})");
  app_->Take(R"({"type":"remove_history_entry","window":3,"index":0})");

  EXPECT_EQ(desk_.calls,
            (Lines{"open https://a.test/2 as com.anthropic.Claude restoring 2 "
                   "entries at 1",
                   "remove entry 10 0"}));
}

TEST_F(ElectronAppTest, ARestoredHistoryOpensOnlyWhatItsSessionOpens) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/",)"
             R"("history":{"entries":[{"url":"file:///a","title":""},)"
             R"({"url":"https://a.test/","title":""}],"index":1}})");

  EXPECT_TRUE(desk_.calls.empty());
  ASSERT_EQ(sent_.size(), 1u);
  EXPECT_TRUE(base::StartsWith(sent_[0], R"({"type":"window_refused")"))
      << sent_[0];
}

TEST_F(ElectronAppTest, APagesNavigationsReachTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  const ElectronNavigation navigation{
      .url = GURL("https://a.test/b"),
      .main_frame = true,
      .frame = ElectronFrame{.process = 4, .routing = 1}};
  const ElectronNavigationCommit commit{.navigation = navigation,
                                        .http_response_code = 200,
                                        .http_status_text = "OK"};
  const ElectronLoadFailure failure{
      .url = GURL("https://a.test/b"),
      .error_code = -105,
      .error_description = "ERR_NAME_NOT_RESOLVED"};
  const ElectronFrame frame{.process = 4, .routing = 2};

  page.navigation_started.Run(navigation);
  page.navigation_redirected.Run(navigation);
  page.navigation_committed.Run(commit);
  page.load_failed.Run(failure);
  page.frame_loaded.Run(frame);
  page.frame_created.Run(frame, false);
  EXPECT_EQ(sent_, (Lines{ElectronNavigationStarted(3, navigation),
                          ElectronNavigationRedirected(3, navigation),
                          ElectronNavigationCommitted(3, commit),
                          ElectronLoadFailed(3, failure),
                          ElectronFrameLoaded(3, frame),
                          ElectronFrameCreated(3, frame, false)}));

  // What raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.navigation_started.Run(navigation);
  page.load_failed.Run(failure);
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APagesNavigationWaitsForTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  app_->Take(R"({"type":"navigation_listen","window":3,"listening":true})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  const ElectronNavigation navigation{.url = GURL("https://b.test/"),
                                      .main_frame = true};
  std::vector<bool> answers;
  const auto answer = [&answers](bool proceed) { answers.push_back(proceed); };

  page.will_navigate.Run(navigation, false, base::BindLambdaForTesting(answer));
  page.will_navigate.Run(navigation, true, base::BindLambdaForTesting(answer));
  EXPECT_EQ(sent_, (Lines{ElectronWillNavigate(1, 3, navigation, false),
                          ElectronWillNavigate(2, 3, navigation, true)}));
  EXPECT_TRUE(answers.empty());

  app_->Take(R"({"type":"navigation_answer","ask":2,"proceed":true})");
  app_->Take(R"({"type":"navigation_answer","ask":1,"proceed":false})");
  EXPECT_EQ(answers, (std::vector<bool>{true, false}));
}

TEST_F(ElectronAppTest, APagesNavigationGoesAtOnceWhenTheAppDoesNotListen) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  app_->Take(R"({"type":"navigation_listen","window":3,"listening":true})");
  app_->Take(R"({"type":"navigation_listen","window":3,"listening":false})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  std::optional<bool> proceed;

  page.will_navigate.Run(
      ElectronNavigation{.url = GURL("https://b.test/"), .main_frame = true},
      false, base::BindLambdaForTesting([&proceed](bool go) { proceed = go; }));

  EXPECT_EQ(proceed, true);
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APagesBeforeUnloadAsksTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  std::optional<bool> unload;

  page.will_prevent_unload.Run(
      base::BindLambdaForTesting([&unload](bool leave) { unload = leave; }));
  EXPECT_EQ(sent_, Lines{ElectronWillPreventUnload(1, 3)});
  app_->Take(R"({"type":"unload_answer","ask":1,"unload":true})");
  EXPECT_EQ(unload, true);
}

TEST_F(ElectronAppTest, ANavigationOrUnloadAnswerNobodyWaitsForIsRefused) {
  Hello();

  app_->Take(R"({"type":"navigation_answer","ask":4,"proceed":true})");
  app_->Take(R"({"type":"unload_answer","ask":5,"unload":true})");

  EXPECT_EQ(sent_, (Lines{R"({"type":"refused","why":"no navigation is )"
                          R"(waiting for answer 4"})"
                          "\n",
                          R"({"type":"refused","why":"no page's )"
                          R"(beforeunload is waiting for answer 5"})"
                          "\n"}));
}

TEST_F(ElectronAppTest, AClosedWindowsPageNeitherNavigatesNorStays) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  app_->Listed({});
  sent_.clear();
  std::optional<bool> proceed;
  std::optional<bool> unload;

  page.will_navigate.Run(
      ElectronNavigation{.url = GURL("https://b.test/")}, false,
      base::BindLambdaForTesting([&proceed](bool go) { proceed = go; }));
  page.will_prevent_unload.Run(
      base::BindLambdaForTesting([&unload](bool leave) { unload = leave; }));

  EXPECT_TRUE(sent_.empty());
  EXPECT_EQ(proceed, false);
  EXPECT_EQ(unload, true);
}

TEST_F(ElectronAppTest, AnAppThatGoesStopsItsPagesNavigationsAndLetsThemLeave) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  app_->Take(R"({"type":"navigation_listen","window":3,"listening":true})");
  ElectronPageCalls page = desk_.pages.at("10");
  std::optional<bool> proceed;
  std::optional<bool> unload;
  page.will_navigate.Run(
      ElectronNavigation{.url = GURL("https://b.test/")}, false,
      base::BindLambdaForTesting([&proceed](bool go) { proceed = go; }));
  page.will_prevent_unload.Run(
      base::BindLambdaForTesting([&unload](bool leave) { unload = leave; }));

  app_.reset();

  EXPECT_EQ(proceed, false);
  EXPECT_EQ(unload, true);
}

TEST_F(ElectronAppTest, APageDownloadsWhatTheAppAsks) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  desk_.calls.clear();

  app_->Take(R"({"type":"download_url","window":3,)"
             R"("url":"https://a.test/x.zip","headers":[["Accept","*/*"]]})");
  EXPECT_EQ(desk_.calls, Lines{"download 10 https://a.test/x.zip Accept=*/*"});
}

TEST_F(ElectronAppTest, APageEditsAndFindsAsTheAppAsks) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"edit","window":3,"command":"select_all"})");
  app_->Take(R"({"type":"replace","window":3,"text":"cat",)"
             R"("misspelling":true})");
  app_->Take(R"({"type":"find_in_page","window":3,"request":2,"text":"dog",)"
             R"("forward":true,"find_next":false,"match_case":false})");
  app_->Take(
      R"({"type":"stop_find_in_page","window":3,"action":"keep_selection"})");
  EXPECT_EQ(
      desk_.calls,
      (Lines{"edit 10 " + base::NumberToString(static_cast<int>(
                              ElectronEditCommand::kSelectAll)),
             "replace misspelling 10 cat", "find 10 2 dog",
             "stop find 10 " + base::NumberToString(static_cast<int>(
                                   ElectronStopFindAction::kKeepSelection))}));

  page.found.Run(ElectronFindResult{
      .request = 2, .matches = 1, .active_match_ordinal = 1, .width = 4});
  EXPECT_EQ(sent_,
            Lines{"{\"active_match_ordinal\":1,\"matches\":1,\"request\":2,"
                  "\"selection\":{\"height\":0,\"width\":4,\"x\":0,\"y\":0},"
                  "\"type\":\"found_in_page\",\"window\":3}\n"});

  // An answer that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.found.Run(ElectronFindResult{.request = 3});
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APagesContextMenuGoesToTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();

  const ElectronContextMenu menu{.x = 4, .y = 5, .selection_text = "cat"};
  page.context_menu.Run(menu);
  EXPECT_EQ(sent_, Lines{ElectronContextMenuAsked(3, menu)});

  // A menu that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.context_menu.Run(menu);
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, AWindowHasItsOwnTitleAndMayHide) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("title":"Claude","hidden":true})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();

  app_->Take(R"({"type":"set_title","window":1,"title":"Claude 2"})");
  app_->Take(R"({"type":"set_hidden","window":1,"hidden":false})");
  app_->Take(R"({"type":"set_hidden","window":1,"hidden":true})");
  app_->Take(R"({"type":"set_title","window":2,"title":"no"})");
  app_->Take(R"({"type":"set_hidden","window":2,"hidden":true})");
  app_->Take(R"({"type":"set_hidden","window":9,"hidden":true})");

  EXPECT_EQ(desk_.calls,
            (Lines{"open https://a.test/ as com.anthropic.Claude titled Claude "
                   "hidden",
                   "open view https://a.test/ as com.anthropic.Claude",
                   "title 10 Claude 2", "show 10", "hide 10"}));
  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                   "view, and only a window has a title\",\"window\":2}\n",
                   "{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                   "view, and only a window has hiding\",\"window\":2}\n",
                   "{\"type\":\"window_refused\",\"why\":\"window 9 is not "
                   "open\",\"window\":9}\n"}));
}

TEST_F(ElectronAppTest,
       AWindowAsksForAttentionLetsThePointerThroughAndIsShaped) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"flash_frame","window":1,"flash":true})");
  app_->Take(R"({"type":"set_ignore_mouse_events","window":1,"ignore":true})");
  app_->Take(R"({"type":"set_shape","window":1,"rects":[)"
             R"({"x":1,"y":2,"width":30,"height":40},)"
             R"({"x":50,"y":60,"width":7,"height":8}]})");
  app_->Take(R"({"type":"flash_frame","window":1,"flash":false})");
  app_->Take(R"({"type":"set_shape","window":2,"rects":[]})");

  EXPECT_EQ(desk_.calls,
            (Lines{"urgent 10", "pointer through 10",
                   "shape 10 1,2 30x40 50,60 7x8", "not urgent 10"}));
  EXPECT_EQ(sent_,
            Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                  "view, and only a window has a shape\",\"window\":2}\n"});
}

TEST_F(ElectronAppTest, AWindowOpensTheEnginesOwnBlankAndDataPages) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"about:blank"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"data:text/html,a",)"
             R"("view":true})");
  app_->Take(R"({"type":"load_url","window":2,"url":"data:text/html,b"})");

  EXPECT_EQ(desk_.calls,
            (Lines{"open about:blank as com.anthropic.Claude",
                   "open view data:text/html,a as com.anthropic.Claude",
                   "load 11 data:text/html,b"}));
  EXPECT_EQ(sent_, (Lines{"{\"type\":\"window_opened\",\"window\":1}\n",
                          "{\"type\":\"window_opened\",\"window\":2}\n"}));
}

TEST_F(ElectronAppTest, TheMouseBackAndForwardButtonsAreTheAppsCommands) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();

  page.app_command.Run(ElectronAppCommand::kBrowserBackward);
  page.app_command.Run(ElectronAppCommand::kBrowserForward);
  EXPECT_EQ(sent_, (Lines{"{\"command\":\"browser-backward\",\"type\":"
                          "\"app_command\",\"window\":3}\n",
                          "{\"command\":\"browser-forward\",\"type\":"
                          "\"app_command\",\"window\":3}\n"}));

  // A press that raced the window closing says nothing.
  app_->Listed({});
  sent_.clear();
  page.app_command.Run(ElectronAppCommand::kBrowserBackward);
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APageFindsTheAppsWindowsByTheirNumbers) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":4,"url":"https://a.test/",)"
             R"("view":true})");
  ElectronPageCalls page = desk_.pages.at("11");

  EXPECT_EQ(page.window_source.Run(3), "10");
  // A view is no window to capture, and 9 is no window at all.
  EXPECT_EQ(page.window_source.Run(4), std::nullopt);
  EXPECT_EQ(page.window_source.Run(9), std::nullopt);

  app_->Listed({});
  EXPECT_EQ(page.window_source.Run(3), std::nullopt);
}

TEST_F(ElectronAppTest, OnlyThePageAWebviewsPageWasOpenedForShowsIt) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":3,"url":"https://b.test/",)"
             R"("view":true,"embedder":1})");
  app_->Take(R"({"type":"open_window","window":4,"url":"https://b.test/",)"
             R"("view":true})");
  sent_.clear();

  EXPECT_EQ(desk_.pages.at("10").webview_window.Run(3), "12");
  // Not another page, nor its own, and no window that isn't a <webview>'s.
  EXPECT_EQ(desk_.pages.at("11").webview_window.Run(3), std::nullopt);
  EXPECT_EQ(desk_.pages.at("12").webview_window.Run(3), std::nullopt);
  EXPECT_EQ(desk_.pages.at("10").webview_window.Run(2), std::nullopt);
  EXPECT_EQ(desk_.pages.at("10").webview_window.Run(4), std::nullopt);
  EXPECT_EQ(desk_.pages.at("10").webview_window.Run(9), std::nullopt);

  // No window holds it: the shell never lists it.
  app_->Take(R"({"type":"set_views","window":1,"views":[)"
             R"({"window":3,"x":0,"y":0,"width":1,"height":1}]})");
  // It has no <webview>s of its own, and one needs its window open.
  app_->Take(R"({"type":"open_window","window":5,"url":"https://c.test/",)"
             R"("view":true,"embedder":3})");
  app_->Take(R"({"type":"open_window","window":5,"url":"https://c.test/",)"
             R"("view":true,"embedder":9})");
  EXPECT_EQ(
      sent_,
      (Lines{
          "{\"type\":\"window_refused\",\"why\":\"view 3 is a "
          "\\u003Cwebview>'s "
          "page, which only its element shows\",\"window\":1}\n",
          "{\"type\":\"window_refused\",\"why\":\"window 3 is a "
          "\\u003Cwebview>'s page, which has none of its own\",\"window\":5}\n",
          "{\"type\":\"window_refused\",\"why\":\"window 9 is not open, so "
          "its page has no \\u003Cwebview>\",\"window\":5}\n"}));
  EXPECT_TRUE(desk_.held.empty());

  app_->Listed({});
  EXPECT_EQ(desk_.pages.at("10").webview_window.Run(3), std::nullopt);
}

TEST_F(ElectronAppTest, APageOpensWithItsScriptsOffAndItsBlinkFeatures) {
  Hello();
  desk_.calls.clear();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("javascript":false,"blink_features":["CSSVariables"],)"
             R"("disabled_blink_features":["Auxclick","KeyboardEventKey"]})");
  EXPECT_EQ(desk_.calls,
            Lines{"open https://a.test/ as com.anthropic.Claude without "
                  "scripts with CSSVariables without "
                  "Auxclick,KeyboardEventKey"});
}

TEST_F(ElectronAppTest, AMessageBoxGoesOverItsWindowAndItsAnswerBack) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();
  const std::string box =
      R"("box_type":"none","title":"","message":"Quit?","detail":"",)"
      R"("buttons":["Cancel","Quit"],"default_id":1,"cancel_id":0,)"
      R"("checkbox_label":"","checkbox_checked":false)";

  app_->Take(R"({"type":"show_message_box","window":1,"box":5,)" + box + "}");
  app_->Take(R"({"type":"show_message_box","window":2,"box":6,)" + box + "}");

  ASSERT_EQ(desk_.message_boxes.size(), 1u);
  EXPECT_EQ(desk_.message_boxes[0].id, "10");
  EXPECT_EQ(desk_.message_boxes[0].box.buttons, 2);
  EXPECT_EQ(desk_.message_boxes[0].box.cancel_id, 0);
  EXPECT_EQ(sent_, (Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is "
                          "a view: a message box goes over a window\","
                          "\"window\":2}\n"}));

  desk_.calls.clear();
  app_->Take(R"({"type":"close_message_box","window":1,"box":5})");
  EXPECT_EQ(desk_.calls, Lines{"close message box 5 over 10"});

  // Answered even after the window closed, as the app waits on every box.
  app_->Listed({});
  sent_.clear();
  // Its close raced the window's, which the app hears of.
  app_->Take(R"({"type":"close_message_box","window":1,"box":5})");
  EXPECT_EQ(sent_, Lines{});
  std::move(desk_.message_boxes[0].answered).Run(1, true);
  EXPECT_EQ(sent_, Lines{"{\"box\":5,\"checkbox_checked\":true,"
                         "\"response\":1,\"type\":\"message_box_answered\","
                         "\"window\":1}\n"});
}

TEST_F(ElectronAppTest, APopupMenuGoesOverItsWindowAndItsChoiceBack) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  sent_.clear();
  desk_.calls.clear();
  const std::string menu =
      R"("menu":[{"id":3,"type":"normal","label":"Settings",)"
      R"("enabled":true,"visible":true,"checked":false}])";

  app_->Take(R"({"type":"popup_menu","window":1,"popup":4,)" + menu +
             R"(,"x":5,"y":6})");
  app_->Take(R"({"type":"popup_menu","window":2,"popup":5,)" + menu + "}");
  // An old popup's number closes nothing; the shown one's closes it.
  app_->Take(R"({"type":"close_popup_menu","window":1,"popup":3})");
  app_->Take(R"({"type":"close_popup_menu","window":1,"popup":4})");

  ASSERT_EQ(desk_.popups.size(), 1u);
  EXPECT_EQ(desk_.popups[0].id, "10");
  EXPECT_EQ(desk_.popups[0].menu.menu,
            R"([{"checked":false,"enabled":true,"id":3,"label":"Settings",)"
            R"("type":"normal","visible":true}])");
  EXPECT_EQ(desk_.popups[0].menu.x, 5);
  EXPECT_EQ(desk_.popups[0].menu.y, 6);
  EXPECT_EQ(desk_.calls, (Lines{"popup over 10", "close popup over 10"}));
  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                   "view, and only a window has a popup menu\","
                   "\"window\":2}\n",
                   "{\"command\":0,\"popup\":5,\"type\":\"popup_menu_closed\","
                   "\"window\":2}\n"}));

  // Heard even after the window closed, as the app waits on every popup.
  app_->Listed({});
  sent_.clear();
  std::move(desk_.popups[0].closed).Run(3);
  EXPECT_EQ(sent_, Lines{"{\"command\":3,\"popup\":4,"
                         "\"type\":\"popup_menu_closed\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, OnlyAWindowHoldsViewsAndOnlyViews) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("view":true})");
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  sent_.clear();
  const std::string place = R"("x":0,"y":0,"width":1,"height":1})";

  app_->Take(R"({"type":"set_views","window":2,"views":[]})");
  app_->Take(R"({"type":"set_views","window":1,"views":[{"window":3,)" + place +
             "]}");
  app_->Take(R"({"type":"set_views","window":1,"views":[{"window":9,)" + place +
             "]}");
  app_->Take(R"({"type":"set_views","window":1,"views":[{"window":2,)" + place +
             R"(,{"window":2,)" + place + "]}");

  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_refused\",\"why\":\"window 2 is a "
                   "view, and only a window holds views\",\"window\":2}\n",
                   "{\"type\":\"window_refused\",\"why\":\"window 3 is a "
                   "window, not a view\",\"window\":1}\n",
                   "{\"type\":\"window_refused\",\"why\":\"view 9 is not "
                   "open\",\"window\":1}\n",
                   "{\"type\":\"window_refused\",\"why\":\"view 2 is listed "
                   "twice\",\"window\":1}\n"}));
  EXPECT_TRUE(desk_.held.empty());
}

TEST_F(ElectronAppTest, APagesNewSizeReachesTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();

  desk_.pages.at("10").resized.Run(800, 600);
  app_->Listed({});
  desk_.pages.at("10").resized.Run(1, 1);

  EXPECT_EQ(sent_, (Lines{"{\"height\":600,\"type\":\"resized\","
                          "\"width\":800,\"window\":2}\n",
                          "{\"type\":\"window_closed\",\"window\":2}\n"}));
}

TEST_F(ElectronAppTest, APagesSendReachesTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();

  desk_.pages.at("10").sent.Run("ping", OneAndA(), std::nullopt, std::nullopt);

  EXPECT_EQ(sent_, Lines{R"({"args":[1,"a"],"channel":"ping",)"
                         R"("type":"ipc_message","window":2})"
                         "\n"});
}

TEST_F(ElectronAppTest, AFrameWithAPreloadOfItsOwnTalksToTheAppByName) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("preload":"p","preload_in_frames":true})");
  sent_.clear();
  desk_.calls.clear();
  const ElectronFrame frame{.process = 4, .routing = 2};
  Answer answer;

  desk_.pages.at("10").sent.Run("ping", base::ListValue(), frame, std::nullopt);
  desk_.pages.at("10").invoked.Run("get", base::ListValue(), frame,
                                   std::nullopt, Into(answer));
  desk_.pages.at("10").posted.Run("port", base::Value(1), {}, frame,
                                  std::nullopt);
  app_->Take(R"({"type":"ipc_send","window":2,"channel":"pong","args":[],)"
             R"("frame":{"process":4,"routing":2}})");

  EXPECT_EQ(sent_, (Lines{ElectronIpcMessage(2, "ping", base::ListValue(),
                                             frame, std::nullopt),
                          ElectronIpcInvoke(2, 1, "get", base::ListValue(),
                                            frame, std::nullopt),
                          ElectronIpcPost(2, "port", base::Value(1), {}, frame,
                                          std::nullopt)}));
  EXPECT_EQ(desk_.calls, Lines{"send 10's frame 2 pong []"});
}

TEST_F(ElectronAppTest, APagesInvokeIsAnsweredByTheAppsReply) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();
  Answer first;
  Answer second;

  desk_.pages.at("10").invoked.Run("get", OneAndA(), std::nullopt, std::nullopt,
                                   Into(first));
  desk_.pages.at("10").invoked.Run("get", base::ListValue(), std::nullopt,
                                   std::nullopt, Into(second));
  app_->Take(R"({"type":"ipc_reply","invoke":2,"error":"no handler"})");
  app_->Take(R"({"type":"ipc_reply","invoke":1,"result":{"v":7}})");

  EXPECT_EQ(sent_, (Lines{R"({"args":[1,"a"],"channel":"get","invoke":1,)"
                          R"("type":"ipc_invoke","window":2})"
                          "\n",
                          R"({"args":[],"channel":"get","invoke":2,)"
                          R"("type":"ipc_invoke","window":2})"
                          "\n"}));
  ASSERT_TRUE(first.has_value() && first->has_value());
  EXPECT_EQ(base::WriteJson(**first), R"({"v":7})");
  ASSERT_TRUE(second.has_value());
  EXPECT_EQ(*second, base::unexpected("no handler"));
}

TEST_F(ElectronAppTest, AReplyNobodyWaitsOnIsRefused) {
  Hello();

  app_->Take(R"({"type":"ipc_reply","invoke":9,"result":1})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"refused\","
                         "\"why\":\"no invoke 9 is waiting\"}\n"});
}

TEST_F(ElectronAppTest, AnInvokeFromAClosedWindowFails) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  app_->Listed({});
  sent_.clear();
  Answer answer;

  page.invoked.Run("get", base::ListValue(), std::nullopt, std::nullopt,
                   Into(answer));
  page.sent.Run("ping", base::ListValue(), std::nullopt, std::nullopt);

  ASSERT_TRUE(answer.has_value());
  EXPECT_EQ(*answer, base::unexpected("the window is closed"));
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, APageThatGoesFailsItsInvokesAndNoOthers) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  Answer going;
  Answer staying;
  desk_.pages.at("10").invoked.Run("get", base::ListValue(), std::nullopt,
                                   std::nullopt, Into(going));
  desk_.pages.at("11").invoked.Run("get", base::ListValue(), std::nullopt,
                                   std::nullopt, Into(staying));
  sent_.clear();

  desk_.pages.at("10").gone.Run();

  EXPECT_EQ(going, base::unexpected("the page is gone"));
  EXPECT_FALSE(staying.has_value());

  // The app's handlers settle late: electron-host exits on a refusal.
  app_->Take(R"({"type":"ipc_reply","invoke":1,"result":1})");
  app_->Take(R"({"type":"ipc_reply","invoke":2,"error":"no handler"})");

  EXPECT_EQ(sent_, Lines{R"({"type":"page_gone","window":2})"
                         "\n"});
  EXPECT_EQ(staying, base::unexpected("no handler"));
}

TEST_F(ElectronAppTest, AWindowThatClosesFailsItsPagesInvokes) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  Answer invoke;
  Answer sync;
  desk_.pages.at("10").invoked.Run("get", base::ListValue(), std::nullopt,
                                   std::nullopt, Into(invoke));
  desk_.pages.at("10").sent_sync.Run("get", base::ListValue(), std::nullopt,
                                     std::nullopt, Into(sync));

  app_->Listed({});

  EXPECT_EQ(invoke, base::unexpected("the window is closed"));
  EXPECT_EQ(sync, base::unexpected("the window is closed"));
}

TEST_F(ElectronAppTest, TheAppsSendReachesItsWindowsPage) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  desk_.calls.clear();

  app_->Take(R"({"type":"ipc_send","window":2,"channel":"ping",)"
             R"("args":[1,"a"]})");

  EXPECT_EQ(desk_.calls, Lines{R"(send 10 ping [1,"a"])"});
}

TEST_F(ElectronAppTest, TheAppsJavaScriptRunsInItsWindowsPageAndAnswers) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  desk_.calls.clear();
  sent_.clear();

  app_->Take(R"({"type":"execute_javascript","window":2,"call":1,)"
             R"("code":"document.title","user_gesture":true})");
  app_->Take(R"({"type":"execute_javascript","window":2,"call":2,)"
             R"("code":"throw 1"})");
  ASSERT_EQ(desk_.calls,
            (Lines{"run 10 document.title with a gesture", "run 10 throw 1"}));
  std::move(desk_.ran[1]).Run(base::unexpected("Uncaught 1"));
  std::move(desk_.ran[0]).Run(base::Value("A"));

  EXPECT_EQ(sent_, (Lines{R"({"call":2,"error":"Uncaught 1",)"
                          R"("type":"javascript_result","window":2})"
                          "\n",
                          R"({"call":1,"result":"A",)"
                          R"("type":"javascript_result","window":2})"
                          "\n"}));
}

TEST_F(ElectronAppTest, APagesSendSyncIsAnsweredByTheAppsReply) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();
  Answer answer;

  desk_.pages.at("10").sent_sync.Run("get", OneAndA(), std::nullopt,
                                     std::nullopt, Into(answer));
  app_->Take(R"({"type":"ipc_reply","invoke":1,"result":"v"})");

  EXPECT_EQ(sent_, Lines{R"({"args":[1,"a"],"channel":"get","invoke":1,)"
                         R"("type":"ipc_send_sync","window":2})"
                         "\n"});
  ASSERT_TRUE(answer.has_value() && answer->has_value());
  EXPECT_EQ(base::WriteJson(**answer), R"("v")");
}

TEST_F(ElectronAppTest, APagesPortsReachTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();
  const ElectronPageCalls& page = desk_.pages.at("10");

  page.posted.Run("port", base::Value("hi"), {"r1"}, std::nullopt,
                  std::nullopt);
  page.port_posted.Run("r1", base::Value(3));
  page.port_closed.Run("r1");
  page.gone.Run();

  EXPECT_EQ(sent_,
            (Lines{R"({"channel":"port","message":"hi","ports":["r1"],)"
                   R"("type":"ipc_post","window":2})"
                   "\n",
                   R"({"data":3,"port":"r1","type":"port_message","window":2})"
                   "\n",
                   R"({"port":"r1","type":"port_closed","window":2})"
                   "\n",
                   R"({"type":"page_gone","window":2})"
                   "\n"}));
}

TEST_F(ElectronAppTest, AReplacedPagesLastMessagesSayItSentThem) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  sent_.clear();
  const ElectronPageCalls& page = desk_.pages.at("10");
  const ElectronLeavingPage leaving{.frame = {.process = 5, .routing = 7},
                                    .url = "https://a.test/b",
                                    .origin = "https://a.test"};
  Answer invoke;
  Answer sync;

  page.sent.Run("c", base::ListValue(), std::nullopt, leaving);
  page.invoked.Run("c", base::ListValue(), std::nullopt, leaving, Into(invoke));
  page.sent_sync.Run("c", base::ListValue(), std::nullopt, leaving, Into(sync));
  page.posted.Run("c", base::Value("hi"), {}, std::nullopt, leaving);

  EXPECT_EQ(sent_, (Lines{ElectronIpcMessage(2, "c", base::ListValue(),
                                             std::nullopt, leaving),
                          ElectronIpcInvoke(2, 1, "c", base::ListValue(),
                                            std::nullopt, leaving),
                          ElectronIpcSendSync(2, 2, "c", base::ListValue(),
                                              std::nullopt, leaving),
                          ElectronIpcPost(2, "c", base::Value("hi"), {},
                                          std::nullopt, leaving)}));
}

TEST_F(ElectronAppTest, AClosedWindowsPortsSayNothing) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  app_->Listed({});
  sent_.clear();
  Answer answer;

  page.sent_sync.Run("get", base::ListValue(), std::nullopt, std::nullopt,
                     Into(answer));
  page.posted.Run("port", base::Value(), {}, std::nullopt, std::nullopt);
  page.port_posted.Run("r1", base::Value());
  page.port_closed.Run("r1");
  page.gone.Run();

  ASSERT_TRUE(answer.has_value());
  EXPECT_EQ(*answer, base::unexpected("the window is closed"));
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, TheAppsPortsReachItsWindowsPage) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  desk_.calls.clear();
  sent_.clear();

  app_->Take(R"({"type":"ipc_post","window":2,"channel":"port",)"
             R"("message":{"a":1},"ports":["m1","m2"]})");
  app_->Take(R"({"type":"port_post","window":2,"port":"r1","data":[2]})");
  app_->Take(R"({"type":"port_close","window":2,"port":"m1"})");
  app_->Take(R"({"type":"port_close","window":3,"port":"m1"})");

  EXPECT_EQ(desk_.calls, (Lines{R"(post 10 port {"a":1} m1 m2)",
                                "port 10 r1 [2]", "close port 10 m1"}));
  EXPECT_EQ(sent_, Lines{R"({"type":"window_refused","why":"window 3 is not )"
                         R"(open","window":3})"
                         "\n"});
}

// A page's loader that writes down what the app answers.
class FakeResponder final : public ElectronResponder {
 public:
  explicit FakeResponder(std::vector<std::string>& log) : log_(log) {}
  ~FakeResponder() override { log_->push_back("gone"); }

  void Respond(ElectronResponse response) override {
    std::string line = "respond " + base::NumberToString(response.status);
    for (const auto& [name, value] : response.headers) {
      line += " " + name + "=" + value;
    }
    if (const auto* body = std::get_if<std::string>(&response.body)) {
      line += " body " + *body;
    } else if (const auto* file = std::get_if<base::FilePath>(&response.body)) {
      line += " file " + file->value();
    } else {
      line += " streamed";
    }
    log_->push_back(line);
  }
  void Fail(const std::string& why) override { log_->push_back("fail " + why); }
  void Data(std::string bytes) override { log_->push_back("data " + bytes); }
  void End(const std::optional<std::string>& error) override {
    log_->push_back(error.has_value() ? "end " + *error : "end");
  }

 private:
  const raw_ref<std::vector<std::string>> log_;
};

ElectronFetch Get(std::string_view url) {
  return ElectronFetch{.url = GURL(url),
                       .method = "GET",
                       .headers = {{"accept", "*/*"}},
                       .body = std::nullopt};
}

constexpr char kOpenOwn[] =
    R"({"type":"open_window","window":1,"url":"https://a.test/"})";

TEST_F(ElectronAppTest, AWindowOpensInItsSessionsPartition) {
  Hello();

  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("session":"persist:cowork"})");

  EXPECT_EQ(desk_.partitions.at("10"),
            (WebViewPartition{.name = "electron-claude", .persist = true}));
  EXPECT_EQ(
      desk_.partitions.at("11"),
      (WebViewPartition{.name = "electron-claude:cowork", .persist = true}));
  ASSERT_TRUE(desk_.sessions.at("10") && desk_.sessions.at("11"));
  EXPECT_EQ(desk_.sessions.at("10")->name(), "");
  EXPECT_EQ(desk_.sessions.at("11")->name(), "persist:cowork");
}

TEST_F(ElectronAppTest, APagesPreconnectIsItsSessions) {
  Hello();
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("session":"persist:cowork"})");
  sent_.clear();

  desk_.sessions.at("10")->TellPreconnect(GURL("https://b.test/"), true);

  EXPECT_EQ(sent_, Lines{"{\"allow_credentials\":true,"
                         "\"session\":\"persist:cowork\","
                         "\"type\":\"preconnect\","
                         "\"url\":\"https://b.test/\"}\n"});
}

TEST_F(ElectronAppTest, DictionariesAndTheGpuAreToldOnlyAfterHello) {
  app_->SpellcheckDictionaryInitialized("en-US");
  app_->GpuInfoUpdated();
  EXPECT_TRUE(sent_.empty());

  app_->Take(kHello);
  app_->SpellcheckDictionaryInitialized("en-US");
  app_->SpellcheckDictionaryInitialized("de-DE");
  app_->GpuInfoUpdated();

  ASSERT_EQ(sent_.size(), 4u);
  EXPECT_EQ(sent_[1],
            "{\"language\":\"en-US\","
            "\"type\":\"spellcheck_dictionary_initialized\"}\n");
  EXPECT_EQ(sent_[2],
            "{\"language\":\"de-DE\","
            "\"type\":\"spellcheck_dictionary_initialized\"}\n");
  EXPECT_EQ(sent_[3], "{\"type\":\"gpu_info_update\"}\n");
}

TEST_F(ElectronAppTest, ASessionThatNamesNoPartitionRefusesItsWindow) {
  Hello();

  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("session":"persist:"})");

  EXPECT_EQ(sent_, Lines{R"({"type":"window_refused","why":"a partition of )"
                         R"(\"persist:\" names no partition to keep",)"
                         R"("window":2})"
                         "\n"});
  EXPECT_TRUE(desk_.calls.empty());
}

TEST_F(ElectronAppTest, AFileOpensOnceItsSessionHandlesFile) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"file:///opt/a.html"})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"file"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"file:///opt/a.html"})");
  app_->Take(R"({"type":"open_window","window":3,"url":"file:///opt/a.html",)"
             R"("session":"other"})");

  EXPECT_EQ(sent_,
            (Lines{R"({"type":"window_refused","why":"file: URLs open once )"
                   R"(the app handles file:","window":1})"
                   "\n",
                   "{\"type\":\"window_opened\",\"window\":2}\n",
                   R"({"type":"window_refused","why":"file: URLs open once )"
                   R"(the app handles file:","window":3})"
                   "\n"}));
  EXPECT_EQ(desk_.calls,
            Lines{"open file:///opt/a.html as com.anthropic.Claude"});
}

TEST_F(ElectronAppTest, ALoadIsCheckedAgainstItsWindowsSession) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"load_url","window":1,"url":"app://localhost/"})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"app"})");
  app_->Take(R"({"type":"load_url","window":1,"url":"app://localhost/"})");

  EXPECT_EQ(sent_, Lines{R"({"type":"window_refused","why":"app: URLs open )"
                         R"(once the app handles app:","window":1})"
                         "\n"});
  EXPECT_EQ(desk_.calls, Lines{"load 10 app://localhost/"});
}

TEST_F(ElectronAppTest, ASessionHandlesWhatTheAppHandlesThere) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/",)"
             R"("session":"other"})");

  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"https"})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"file"})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"app"})");
  app_->Take(R"({"type":"unhandle_protocol","session":"","scheme":"app"})");

  const ElectronSession& own = *desk_.sessions.at("10");
  const ElectronSession& other = *desk_.sessions.at("11");
  EXPECT_TRUE(own.Handles("https"));
  EXPECT_TRUE(own.Handles("file"));
  EXPECT_FALSE(own.Handles("app"));
  EXPECT_FALSE(own.Handles("http"));
  EXPECT_EQ(own.LocalSchemes(/*reads_files=*/true),
            std::vector<std::string>{"file"});
  EXPECT_FALSE(other.Handles("https"));
  EXPECT_TRUE(other.LocalSchemes(/*reads_files=*/true).empty());
}

TEST_F(ElectronAppTest, OnlyADocumentThatReadsFilesLoadsThem) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"file"})");
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"app"})");

  const ElectronSession& session = *desk_.sessions.at("10");
  EXPECT_THAT(session.LocalSchemes(/*reads_files=*/true),
              testing::UnorderedElementsAre("app", "file"));
  EXPECT_THAT(session.LocalSchemes(/*reads_files=*/false),
              testing::ElementsAre("app"));
}

TEST_F(ElectronAppTest, AFetchIsAnsweredByTheAppsResponse) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"file"})");
  sent_.clear();
  std::vector<std::string> log;

  desk_.sessions.at("10")->Fetch(Get("file:///opt/a.html"),
                                 std::make_unique<FakeResponder>(log));
  app_->Take(R"({"type":"protocol_response","request":1,"status":200,)"
             R"("headers":[["content-type","text/html"]],"body":"aGk="})");

  EXPECT_EQ(sent_, Lines{R"({"headers":[["accept","*/*"]],"method":"GET",)"
                         R"("request":1,"session":"",)"
                         R"("type":"protocol_request",)"
                         R"("url":"file:///opt/a.html"})"
                         "\n"});
  EXPECT_EQ(log, (Lines{"respond 200 content-type=text/html body hi", "gone"}));
}

TEST_F(ElectronAppTest, AStreamedBodyComesInPiecesUntilItEnds) {
  Hello();
  app_->Take(kOpenOwn);
  std::vector<std::string> log;
  desk_.sessions.at("10")->Fetch(Get("file:///a"),
                                 std::make_unique<FakeResponder>(log));
  sent_.clear();

  app_->Take(R"({"type":"protocol_response","request":1,"status":206,)"
             R"("headers":[],"stream":true})");
  app_->Take(R"({"type":"protocol_data","request":1,"data":"aGk="})");
  app_->Take(R"({"type":"protocol_data","request":1,"data":"IQ=="})");
  app_->Take(R"({"type":"protocol_end","request":1})");
  app_->Take(R"({"type":"protocol_data","request":1,"data":"IQ=="})");

  EXPECT_EQ(
      log, (Lines{"respond 206 streamed", "data hi", "data !", "end", "gone"}));
  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"no protocol request 1 )"
                         R"(is waiting"})"
                         "\n"});
}

// Fetches in `session` what the app answers with a stream, and returns the
// request's number. `log` hears the answer.
int FetchStreamed(ElectronApp& app,
                  ElectronSession& session,
                  std::vector<std::string>& log) {
  const int request =
      session.Fetch(Get("file:///a"), std::make_unique<FakeResponder>(log));
  app.Take(base::StrCat({R"({"type":"protocol_response","request":)",
                         base::NumberToString(request),
                         R"(,"status":200,"headers":[],"stream":true})"}));
  return request;
}

TEST_F(ElectronAppTest, TheAppHearsWhatThePageTook) {
  std::vector<std::string> log;
  Hello();
  app_->Take(kOpenOwn);
  base::WeakPtr<ElectronSession> session = desk_.sessions.at("10");
  const int request = FetchStreamed(*app_, *session, log);
  app_->Take(R"({"type":"protocol_data","request":1,"data":"aGk="})");
  sent_.clear();

  session->FetchTaken(request, 2);
  app_->Take(R"({"type":"protocol_end","request":1})");
  // Of a request the app has ended, nothing.
  session->FetchTaken(request, 2);

  EXPECT_EQ(sent_, Lines{R"({"bytes":2,"request":1,"type":"protocol_taken"})"
                         "\n"});
}

TEST_F(ElectronAppTest, ACanceledRequestTakesPiecesUntilTheAppEndsIt) {
  std::vector<std::string> log;
  Hello();
  app_->Take(kOpenOwn);
  base::WeakPtr<ElectronSession> session = desk_.sessions.at("10");
  const int request = FetchStreamed(*app_, *session, log);
  sent_.clear();

  session->CancelFetch(request);
  // Sent before the app heard: a refusal would end the app.
  app_->Take(R"({"type":"protocol_data","request":1,"data":"aGk="})");
  app_->Take(R"({"type":"protocol_end","request":1})");
  session->CancelFetch(request);

  EXPECT_EQ(sent_, Lines{R"({"request":1,"type":"protocol_canceled"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AFailedHandlerFailsTheRequest) {
  Hello();
  std::vector<std::string> log;
  app_->Take(kOpenOwn);
  desk_.sessions.at("10")->Fetch(Get("app://localhost/"),
                                 std::make_unique<FakeResponder>(log));

  app_->Take(
      R"({"type":"protocol_response","request":1,"error":"no such page"})");

  EXPECT_EQ(log, (Lines{"fail no such page", "gone"}));
}

TEST_F(ElectronAppTest, ABadResponseFailsItsRequestAndIsRefused) {
  Hello();
  std::vector<std::string> log;
  app_->Take(kOpenOwn);
  desk_.sessions.at("10")->Fetch(Get("app://localhost/"),
                                 std::make_unique<FakeResponder>(log));
  sent_.clear();

  app_->Take(R"({"type":"protocol_response","request":1,"status":99,)"
             R"("headers":[],"body":""})");

  EXPECT_EQ(log, (Lines{R"(fail "status" must be from 100 to 599)", "gone"}));
  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"\"status\" must be )"
                         R"(from 100 to 599"})"
                         "\n"});
}

TEST_F(ElectronAppTest, PiecesOfABodyNotStreamedAreRefused) {
  Hello();
  std::vector<std::string> log;
  app_->Take(kOpenOwn);
  desk_.sessions.at("10")->Fetch(Get("app://localhost/"),
                                 std::make_unique<FakeResponder>(log));
  sent_.clear();

  app_->Take(R"({"type":"protocol_data","request":1,"data":"aGk="})");

  EXPECT_EQ(log, (Lines{"fail the app sent a body's piece before a streamed "
                        "response",
                        "gone"}));
  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"the app sent a body's )"
                         R"(piece before a streamed response"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAppThatGoesDropsItsPagesRequests) {
  Hello();
  std::vector<std::string> log;
  app_->Take(kOpenOwn);
  base::WeakPtr<ElectronSession> session = desk_.sessions.at("10");
  session->Fetch(Get("app://localhost/"), std::make_unique<FakeResponder>(log));

  app_.reset();

  EXPECT_EQ(log, Lines{"gone"});
  EXPECT_FALSE(session);
}

ElectronWebRequestDetails Details(std::string_view url) {
  return ElectronWebRequestDetails{.id = 4,
                                   .url = GURL(url),
                                   .method = "GET",
                                   .resource_type = "mainFrame",
                                   .referrer = ""};
}

// Writes down the answer a waiting request got.
ElectronWebRequestAnswered Into(std::optional<ElectronWebRequestAnswer>& got) {
  return base::BindOnce(
      [](std::optional<ElectronWebRequestAnswer>* got,
         ElectronWebRequestAnswer answer) { *got = std::move(answer); },
      &got);
}

TEST_F(ElectronAppTest, ASessionListensForTheEventsTheAppNames) {
  Hello();
  app_->Take(kOpenOwn);
  const ElectronSession& own = *desk_.sessions.at("10");

  EXPECT_FALSE(own.ListensForWebRequests());
  app_->Take(R"({"type":"web_request_listen","session":"",)"
             R"("events":["before_request","completed"]})");
  EXPECT_TRUE(own.ListensForWebRequests());
  EXPECT_TRUE(own.ListensFor(ElectronWebRequestEvent::kBeforeRequest));
  EXPECT_TRUE(own.ListensFor(ElectronWebRequestEvent::kCompleted));
  EXPECT_FALSE(own.ListensFor(ElectronWebRequestEvent::kHeadersReceived));

  // Each line names them all.
  app_->Take(R"({"type":"web_request_listen","session":"",)"
             R"("events":["headers_received"]})");
  EXPECT_FALSE(own.ListensFor(ElectronWebRequestEvent::kBeforeRequest));
  EXPECT_TRUE(own.ListensFor(ElectronWebRequestEvent::kHeadersReceived));
}

TEST_F(ElectronAppTest, ASessionIsFoundByItsStorage) {
  Hello();
  const auto in = [&](std::string_view session) {
    return *ElectronSessionPartition(
        {.name = "electron-claude", .persist = true}, session);
  };
  EXPECT_FALSE(app_->SessionIn(in("")));

  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"web_request_listen","session":"persist:cowork",)"
             R"("events":["before_request"]})");

  EXPECT_EQ(app_->SessionIn(in("")).get(), desk_.sessions.at("10").get());
  ASSERT_TRUE(app_->SessionIn(in("persist:cowork")));
  EXPECT_EQ(app_->SessionIn(in("persist:cowork"))->name(), "persist:cowork");
  // The same name in memory is another session, and one the app never named,
  // or another app's, is none.
  EXPECT_FALSE(app_->SessionIn(in("cowork")));
  EXPECT_FALSE(app_->SessionIn({.name = "electron-other", .persist = true}));
}

TEST_F(ElectronAppTest, AWorkersLoadMeetsTheSessionThatListens) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"web_request_listen","session":"persist:cowork",)"
             R"("events":["before_request"]})");
  const base::WeakPtr<ElectronSession> silent = desk_.sessions.at("10");
  const base::WeakPtr<ElectronSession> listening =
      app_->SessionIn(*ElectronSessionPartition(
          {.name = "electron-claude", .persist = true}, "persist:cowork"));
  const auto listens = [](const ElectronSession& session) {
    return session.ListensForWebRequests();
  };

  EXPECT_EQ(ElectronSessionServing({silent, listening}, listens).get(),
            listening.get());
  EXPECT_EQ(ElectronSessionServing({silent}, listens).get(), silent.get());
  EXPECT_FALSE(ElectronSessionServing({}, listens));

  // Each asks for a scheme by name: every session has a file: handler.
  app_->Take(R"({"type":"handle_protocol","session":"","scheme":"file"})");
  app_->Take(R"({"type":"handle_protocol","session":"persist:cowork",)"
             R"("scheme":"app"})");
  const auto handles_app = [](const ElectronSession& session) {
    return session.Handles("app");
  };
  EXPECT_EQ(ElectronSessionServing({silent, listening}, handles_app).get(),
            listening.get());
}

TEST_F(ElectronAppTest, AWaitingRequestIsAnsweredByTheApp) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();
  std::optional<ElectronWebRequestAnswer> got;

  desk_.sessions.at("10")->AskWebRequest(
      ElectronWebRequestEvent::kBeforeRequest, "10", Details("https://a.test/"),
      Into(got));
  EXPECT_EQ(got, std::nullopt);
  app_->Take(R"({"type":"web_request_answer","ask":1,)"
             R"("redirect_url":"https://b.test/"})");

  EXPECT_EQ(sent_, Lines{R"({"ask":1,"event":"before_request",)"
                         R"("frame":{"process":0,"routing":0},"id":4,)"
                         R"("main_frame":false,"method":"GET","referrer":"",)"
                         R"("resource_type":"mainFrame","session":"",)"
                         R"("type":"web_request","url":"https://a.test/",)"
                         R"("window":1})"
                         "\n"});
  EXPECT_EQ(got, (ElectronWebRequestAnswer{
                     .ask = 1, .redirect_url = GURL("https://b.test/")}));
}

TEST_F(ElectronAppTest, ARequestNoWindowMadeNamesNone) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();

  desk_.sessions.at("10")->TellWebRequest(ElectronWebRequestEvent::kCompleted,
                                          std::nullopt,
                                          Details("https://a.test/"));

  EXPECT_EQ(sent_, Lines{R"({"event":"completed",)"
                         R"("frame":{"process":0,"routing":0},"id":4,)"
                         R"("main_frame":false,"method":"GET",)"
                         R"("referrer":"","resource_type":"mainFrame",)"
                         R"("session":"","type":"web_request",)"
                         R"("url":"https://a.test/"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAnswerChangesOnlyWhatItsEventCan) {
  Hello();
  app_->Take(kOpenOwn);
  std::optional<ElectronWebRequestAnswer> got;
  desk_.sessions.at("10")->AskWebRequest(
      ElectronWebRequestEvent::kBeforeRequest, "10", Details("https://a.test/"),
      Into(got));
  sent_.clear();

  app_->Take(R"({"type":"web_request_answer","ask":1,)"
             R"("request_headers":[["a","1"]]})");

  // The app's bug fails the request rather than letting it through as if
  // the app had not asked for a change.
  EXPECT_EQ(got, (ElectronWebRequestAnswer{.ask = 1, .cancel = true}));
  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"an answer to )"
                         R"(before_request cannot set request_headers"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAnswerNobodyWaitsForIsRefused) {
  Hello();
  sent_.clear();

  app_->Take(R"({"type":"web_request_answer","ask":7})");

  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"no web request is )"
                         R"(waiting for answer 7"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAppThatGoesCancelsItsWaitingRequests) {
  Hello();
  app_->Take(kOpenOwn);
  std::optional<ElectronWebRequestAnswer> got;
  desk_.sessions.at("10")->AskWebRequest(
      ElectronWebRequestEvent::kHeadersReceived, "10",
      Details("https://a.test/"), Into(got));

  app_.reset();

  EXPECT_EQ(got, (ElectronWebRequestAnswer{.ask = 1, .cancel = true}));
}

// Writes down whether a permission request was granted.
base::OnceCallback<void(bool)> Into(std::optional<bool>& got) {
  return base::BindOnce(
      [](std::optional<bool>* got, bool granted) { *got = granted; }, &got);
}

TEST_F(ElectronAppTest, ASessionHandlesPermissionsWhileTheAppSaysSo) {
  Hello();
  app_->Take(kOpenOwn);
  const ElectronSession& own = *desk_.sessions.at("10");

  EXPECT_FALSE(own.HandlesPermissions());
  app_->Take(R"({"type":"permission_handler","session":"","handle":true})");
  EXPECT_TRUE(own.HandlesPermissions());
  app_->Take(R"({"type":"permission_handler","session":"","handle":false})");
  EXPECT_FALSE(own.HandlesPermissions());
}

TEST_F(ElectronAppTest, APermissionRequestIsAnsweredByTheAppsHandler) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"permission_handler","session":"","handle":true})");
  sent_.clear();
  std::optional<bool> granted;
  std::optional<bool> denied;

  desk_.sessions.at("10")->AskPermission(
      "10",
      {.permission = "notifications",
       .requesting_url = GURL("https://a.test/")},
      Into(granted));
  desk_.sessions.at("10")->AskPermission(
      "10",
      {.permission = "geolocation", .requesting_url = GURL("https://a.test/")},
      Into(denied));
  EXPECT_EQ(granted, std::nullopt);
  app_->Take(R"({"type":"permission_answer","ask":2,"granted":false})");
  app_->Take(R"({"type":"permission_answer","ask":1,"granted":true})");

  EXPECT_EQ(
      sent_,
      (Lines{R"({"ask":1,"main_frame":false,"permission":"notifications",)"
             R"("requesting_url":"https://a.test/","session":"",)"
             R"("type":"permission_request","window":1})"
             "\n",
             R"({"ask":2,"main_frame":false,"permission":"geolocation",)"
             R"("requesting_url":"https://a.test/","session":"",)"
             R"("type":"permission_request","window":1})"
             "\n"}));
  EXPECT_EQ(granted, true);
  EXPECT_EQ(denied, false);
}

class ElectronDisplayMediaTest : public ElectronAppTest {
 protected:
  using Grant = std::optional<ScreenGrant>;

  // The app opens window 1 and answers its pages' getDisplayMedia().
  void Start() {
    Hello();
    app_->Take(kOpenOwn);
    app_->Take(
        R"({"type":"display_media_handler","session":"","handle":true})");
    sent_.clear();
  }
  // Window 1's page asks; what the app grants goes in `grant`, once it says.
  void Ask(std::optional<Grant>& grant) {
    desk_.sessions.at("10")->AskDisplayMedia(
        "10",
        {.audio = true,
         .frame = {.process = 4, .routing = 5},
         .main_frame = true,
         .security_origin = "https://a.test/",
         .user_gesture = true,
         .video = true},
        base::BindLambdaForTesting(
            [&grant](Grant answer) { grant = std::move(answer); }));
  }
};

TEST_F(ElectronDisplayMediaTest, ASessionHandlesItWhileTheAppSaysSo) {
  Hello();
  app_->Take(kOpenOwn);
  const ElectronSession& own = *desk_.sessions.at("10");

  EXPECT_FALSE(own.HandlesDisplayMedia());
  app_->Take(R"({"type":"display_media_handler","session":"","handle":true})");
  EXPECT_TRUE(own.HandlesDisplayMedia());
  app_->Take(R"({"type":"display_media_handler","session":"","handle":false})");
  EXPECT_FALSE(own.HandlesDisplayMedia());
}

TEST_F(ElectronDisplayMediaTest, TheAppLetsTheUserPick) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  EXPECT_EQ(sent_,
            (Lines{R"({"ask":1,"audio":true,"frame":{"process":4,"routing":5},)"
                   R"("main_frame":true,"security_origin":"https://a.test/",)"
                   R"("session":"","type":"display_media_request",)"
                   R"("user_gesture":true,"video":true,"window":1})"
                   "\n"}));
  EXPECT_EQ(grant, std::nullopt);

  app_->Take(
      R"({"type":"display_media_answer","ask":1,"share":"picked","audio":false})");
  EXPECT_EQ(grant, Grant(ScreenGrant{.audio = false}));
}

TEST_F(ElectronDisplayMediaTest, TheAppSharesAWindowOfItsOwn) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"window",)"
             R"("window":1,"audio":true})");
  EXPECT_EQ(grant, Grant(ScreenGrant{.window = "10", .audio = true}));
}

TEST_F(ElectronDisplayMediaTest, TheAppSharesAnotherWindowsSound) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"picked",)"
             R"("audio":true,"sound_window":1,"mute":false})");
  EXPECT_EQ(grant, Grant(ScreenGrant{.sound_window = "10", .mute = false}));

  Ask(grant);
  app_->Take(R"({"type":"display_media_answer","ask":2,"share":"picked",)"
             R"("audio":true,"sound_window":7,"mute":true})");
  EXPECT_EQ(grant, Grant(ScreenGrant{.audio = false, .mute = true}));
}

TEST_F(ElectronDisplayMediaTest, AWindowTheAppDoesNotHaveSharesNothing) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"window",)"
             R"("window":7,"audio":true})");
  EXPECT_EQ(grant, std::optional<Grant>(Grant()));
}

TEST_F(ElectronDisplayMediaTest, TheAppRefuses) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  app_->Take(
      R"({"type":"display_media_answer","ask":1,"share":"nothing","audio":true})");
  EXPECT_EQ(grant, std::optional<Grant>(Grant()));
}

TEST_F(ElectronDisplayMediaTest, AnAppThatGoesFirstSharesNothing) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  app_.reset();
  EXPECT_EQ(grant, std::optional<Grant>(Grant()));
}

TEST_F(ElectronDisplayMediaTest, AnAnswerMustNameAnAskAndItsWindow) {
  Start();
  std::optional<Grant> grant;
  Ask(grant);
  sent_.clear();
  app_->Take(
      R"({"type":"display_media_answer","ask":2,"share":"picked","audio":true})");
  app_->Take(
      R"({"type":"display_media_answer","ask":1,"share":"window","audio":true})");
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"picked",)"
             R"("window":1,"audio":true})");
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"picked",)"
             R"("audio":false,"sound_window":1})");
  app_->Take(R"({"type":"display_media_answer","ask":1,"share":"picked",)"
             R"("audio":false,"mute":true})");
  EXPECT_EQ(sent_.size(), 5u);
  EXPECT_EQ(grant, std::nullopt);

  app_->Take(
      R"({"type":"display_media_answer","ask":1,"share":"picked","audio":true})");
  EXPECT_EQ(grant, Grant(ScreenGrant()));
}

class ElectronDeviceTest : public ElectronAppTest {
 protected:
  // Unset until the app says; then the device's id, or none.
  using Answer = std::optional<std::optional<std::string>>;

  // The app opens window 1, whose page asks for a USB device; what the app
  // answers goes in `answer`, once it says.
  void Ask(Answer& answer) {
    Hello();
    app_->Take(kOpenOwn);
    sent_.clear();
    desk_.sessions.at("10")->AskDevice(
        "10",
        {.devices = {.usb = std::vector<electron_wire::UsbDevice>()},
         .frame = {.process = 4, .routing = 5},
         .main_frame = true,
         .security_origin = "https://a.test/"},
        base::BindLambdaForTesting(
            [&answer](std::optional<std::string> device) {
              answer.emplace(std::move(device));
            }));
  }
};

TEST_F(ElectronDeviceTest, TheAppPicksADevice) {
  Answer answer;
  Ask(answer);
  EXPECT_EQ(sent_,
            (Lines{R"({"ask":1,"devices":{"usb":[]},)"
                   R"("frame":{"process":4,"routing":5},"main_frame":true,)"
                   R"("security_origin":"https://a.test/","session":"",)"
                   R"("type":"device_request","window":1})"
                   "\n"}));
  EXPECT_EQ(answer, std::nullopt);

  app_->Take(R"({"type":"device_answer","ask":1,"device":"guid"})");
  EXPECT_EQ(answer, Answer(std::in_place, "guid"));
}

TEST_F(ElectronDeviceTest, TheAppHearsOfADeviceThatComes) {
  Answer answer;
  Ask(answer);
  sent_.clear();
  desk_.sessions.at("10")->TellDevice(
      "10", {.added = true,
             .devices = {.serial = {{{.id = "token", .name = "ttyS0"}}}},
             .frame = {.process = 4, .routing = 5},
             .main_frame = true});
  EXPECT_EQ(sent_,
            (Lines{R"({"added":true,"devices":{"serial":[{"id":"token",)"
                   R"("name":"ttyS0"}]},"frame":{"process":4,"routing":5},)"
                   R"("main_frame":true,"session":"",)"
                   R"("type":"device_changed","window":1})"
                   "\n"}));
  // Before `answer`, which it answers as it goes.
  app_.reset();
}

TEST_F(ElectronDeviceTest, TheAppHearsOfADeviceAPageGaveUp) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();
  desk_.sessions.at("10")->TellDeviceRevoked(
      "10", {.devices = {.serial = {{{.id = "token", .name = "ttyS0"}}}},
             .frame = {.process = 4, .routing = 5},
             .main_frame = true,
             .origin = "https://a.test"});
  EXPECT_EQ(sent_,
            (Lines{R"({"devices":{"serial":[{"id":"token","name":"ttyS0"}]},)"
                   R"("frame":{"process":4,"routing":5},"main_frame":true,)"
                   R"("origin":"https://a.test","session":"",)"
                   R"("type":"device_revoked","window":1})"
                   "\n"}));
}

TEST_F(ElectronDeviceTest, TheAppSaysWhichUsbClassesItsPagesMayNotClaim) {
  Hello();
  app_->Take(kOpenOwn);
  const ElectronSession& session = *desk_.sessions.at("10");
  EXPECT_EQ(session.usb_protected_classes(), std::nullopt);

  app_->Take(R"({"type":"usb_protected_classes","session":"",)"
             R"("classes":["hid","mass-storage"]})");
  EXPECT_THAT(session.usb_protected_classes(),
              testing::Optional(testing::ElementsAre(0x03, 0x08)));

  app_->Take(R"({"type":"usb_protected_classes","session":"","classes":[]})");
  EXPECT_THAT(session.usb_protected_classes(),
              testing::Optional(testing::IsEmpty()));

  app_->Take(R"({"type":"usb_protected_classes","session":""})");
  EXPECT_EQ(session.usb_protected_classes(), std::nullopt);
}

TEST_F(ElectronDeviceTest, TheAppsHandlerSaysWhetherAPageMayUseADevice) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(
      R"({"type":"device_permission_handler","session":"","handle":true})");
  ElectronSession& session = *desk_.sessions.at("10");
  const url::Origin origin = url::Origin::Create(GURL("https://a.test/"));
  const ElectronDeviceKey key{.id = "token", .lasting = "serial:1:2:s"};
  ASSERT_TRUE(session.device_picks().AsksAbout(origin, key));
  int answers = 0;
  const auto ask = [&] {
    sent_.clear();
    session.AskDevicePermission(
        origin, key, {.serial = {{{.id = "token", .name = "ttyS0"}}}},
        base::BindLambdaForTesting([&answers] { ++answers; }));
  };

  ask();
  EXPECT_EQ(sent_, (Lines{R"({"ask":1,"devices":{"serial":[{"id":"token",)"
                          R"("name":"ttyS0"}]},"origin":"https://a.test",)"
                          R"("session":"","type":"device_permission_check"})"
                          "\n"}));
  EXPECT_EQ(answers, 0);
  app_->Take(R"({"type":"device_permission_answer","ask":1,"granted":true})");
  EXPECT_EQ(answers, 1);
  EXPECT_TRUE(session.device_picks().Has(origin, key));

  ask();
  app_->Take(R"({"type":"device_permission_answer","ask":2,"granted":false})");
  EXPECT_EQ(answers, 2);
  EXPECT_FALSE(session.device_picks().Has(origin, key));

  // An answer names an ask that waits.
  sent_.clear();
  app_->Take(R"({"type":"device_permission_answer","ask":2,"granted":true})");
  EXPECT_EQ(sent_.size(), 1u);
  EXPECT_FALSE(session.device_picks().Has(origin, key));

  // The app goes first.
  ask();
  app_.reset();
  EXPECT_EQ(answers, 3);
}

TEST_F(ElectronDeviceTest, ADeviceNotAskedAboutWaitsItsTurn) {
  Hello();
  app_->Take(kOpenOwn);
  ElectronSession& session = *desk_.sessions.at("10");
  std::string heard;
  const auto hear = [&](std::string_view what) {
    return base::BindLambdaForTesting(
        [&heard, what = std::string(what)] { heard += what; });
  };
  const auto ask = [&](std::string_view what) {
    session.AskDevicePermission(url::Origin::Create(GURL("https://a.test/")),
                                {.id = "token"}, {}, hear(what));
  };

  session.AfterDevicePermissions(hear("1"));
  EXPECT_EQ(heard, "1");

  ask("2");
  ask("3");
  session.AfterDevicePermissions(hear("4"));
  session.AfterDevicePermissions(hear("5"));
  app_->Take(R"({"type":"device_permission_answer","ask":1,"granted":true})");
  EXPECT_EQ(heard, "12");
  app_->Take(R"({"type":"device_permission_answer","ask":2,"granted":true})");
  EXPECT_EQ(heard, "12345");
}

TEST_F(ElectronDeviceTest, AnAppThatGoesFirstPicksNothing) {
  Answer answer;
  Ask(answer);
  app_.reset();
  EXPECT_EQ(answer, Answer(std::in_place));
}

TEST_F(ElectronDeviceTest, AnAnswerMustNameAnAsk) {
  Answer answer;
  Ask(answer);
  sent_.clear();
  app_->Take(R"({"type":"device_answer","ask":2,"device":"guid"})");
  EXPECT_EQ(sent_.size(), 1u);
  EXPECT_EQ(answer, std::nullopt);

  app_->Take(R"({"type":"device_answer","ask":1})");
  EXPECT_EQ(answer, Answer(std::in_place));
}

TEST_F(ElectronAppTest, APermissionCheckReadsTheHandlersLastAnswer) {
  Hello();
  app_->Take(kOpenOwn);
  ElectronSession& own = *desk_.sessions.at("10");
  EXPECT_FALSE(own.HandlesPermissionChecks());
  app_->Take(
      R"({"type":"permission_check_handler","session":"","handle":true})");
  ASSERT_TRUE(own.HandlesPermissionChecks());
  sent_.clear();

  // Not answered yet, and the app is asked once.
  EXPECT_EQ(own.CheckPermission("10", "notifications", "https://a.test",
                                "https://a.test"),
            std::nullopt);
  EXPECT_EQ(own.CheckPermission("10", "geolocation", "https://a.test",
                                "https://a.test"),
            std::nullopt);
  EXPECT_EQ(sent_, (Lines{R"({"embedding_origin":"https://a.test",)"
                          R"("requesting_origin":"https://a.test",)"
                          R"("session":"","type":"permission_check",)"
                          R"("window":1})"
                          "\n"}));
  app_->Take(R"({"type":"permission_check_answers","session":"",)"
             R"("requesting_origin":"https://a.test",)"
             R"("embedding_origin":"https://a.test",)"
             R"("granted":["notifications"]})");
  sent_.clear();

  EXPECT_EQ(own.CheckPermission("10", "notifications", "https://a.test",
                                "https://a.test"),
            true);
  EXPECT_EQ(own.CheckPermission("10", "geolocation", "https://a.test",
                                "https://a.test"),
            false);
  // Another frame's origin is its own question.
  EXPECT_EQ(own.CheckPermission("10", "notifications", "https://b.test",
                                "https://a.test"),
            std::nullopt);
  // Answered, the app is asked again, for the next check.
  EXPECT_EQ(sent_.size(), 2u);
}

TEST_F(ElectronAppTest, AnAppMayAnswerPermissionChecksBeforeTheyAreAsked) {
  Hello();
  app_->Take(kOpenOwn);
  ElectronSession& own = *desk_.sessions.at("10");

  // No handler, no answers.
  app_->Take(R"({"type":"permission_check_answers","session":"",)"
             R"("requesting_origin":"https://a.test",)"
             R"("embedding_origin":"https://a.test","granted":["midi"]})");
  app_->Take(
      R"({"type":"permission_check_handler","session":"","handle":true})");
  EXPECT_EQ(
      own.CheckPermission("10", "midi", "https://a.test", "https://a.test"),
      std::nullopt);
  app_->Take(R"({"type":"permission_check_answers","session":"",)"
             R"("requesting_origin":"https://a.test",)"
             R"("embedding_origin":"https://a.test","granted":["midi"]})");
  EXPECT_EQ(
      own.CheckPermission("10", "midi", "https://a.test", "https://a.test"),
      true);

  // A new handler forgets the old one's answers.
  app_->Take(
      R"({"type":"permission_check_handler","session":"","handle":true})");
  EXPECT_EQ(
      own.CheckPermission("10", "midi", "https://a.test", "https://a.test"),
      std::nullopt);
}

TEST_F(ElectronAppTest, APermissionCheckHandlerOfNoPartitionIsRefused) {
  Hello();
  sent_.clear();

  app_->Take(R"({"type":"permission_check_handler","session":"persist:",)"
             R"("handle":true})");

  ASSERT_EQ(sent_.size(), 1u);
  EXPECT_TRUE(sent_[0].starts_with(R"({"type":"refused")")) << sent_[0];
}

TEST_F(ElectronAppTest, APermissionAnswerNobodyWaitsForIsRefused) {
  Hello();
  sent_.clear();

  app_->Take(R"({"type":"permission_answer","ask":5,"granted":true})");

  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"no permission request )"
                         R"(is waiting for answer 5"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAppThatGoesDeniesItsWaitingPermissions) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"permission_handler","session":"","handle":true})");
  std::optional<bool> got;
  desk_.sessions.at("10")->AskPermission(
      "10", {.permission = "media", .requesting_url = GURL("https://a.test/")},
      Into(got));

  app_.reset();

  EXPECT_EQ(got, false);
}

// A download's control that records what the app did to it.
class FakeDownloadControl final : public ElectronDownloadControl {
 public:
  void Pause() override { done.push_back("pause"); }
  void Resume() override { done.push_back("resume"); }
  void Cancel() override { done.push_back("cancel"); }

  base::WeakPtr<ElectronDownloadControl> GetWeakPtr() {
    return weak_factory_.GetWeakPtr();
  }

  std::vector<std::string> done;

 private:
  base::WeakPtrFactory<FakeDownloadControl> weak_factory_{this};
};

base::OnceCallback<void(ElectronDownloadAnswer)> Into(
    std::optional<ElectronDownloadAnswer>& got) {
  return base::BindOnce(
      [](std::optional<ElectronDownloadAnswer>* got,
         ElectronDownloadAnswer answer) { *got = std::move(answer); },
      &got);
}

ElectronDownloadDetails Csv() {
  return {.url = GURL("https://files.test/a.csv"),
          .url_chain = {GURL("https://files.test/a.csv")},
          .filename = "a.csv",
          .mime_type = "text/csv"};
}

TEST_F(ElectronAppTest, AnAppsWillDownloadSaysWhereADownloadGoes) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();
  FakeDownloadControl control;
  std::optional<ElectronDownloadAnswer> answer;

  const int number = desk_.sessions.at("10")->AskDownload(
      "10", Csv(), control.GetWeakPtr(), Into(answer));
  // Before the answer the download has no item in the app to hear of it.
  desk_.sessions.at("10")->DownloadUpdated(number, {});
  EXPECT_EQ(answer, std::nullopt);
  app_->Take(R"({"type":"download_answer","download":1,"path":"/a.csv"})");

  EXPECT_EQ(number, 1);
  EXPECT_EQ(answer, (ElectronDownloadAnswer{.download = 1,
                                            .path = base::FilePath("/a.csv")}));
  EXPECT_EQ(sent_, Lines{R"({"content_disposition":"","download":1,)"
                         R"("etag":"","filename":"a.csv",)"
                         R"("has_user_gesture":false,"initiator_origin":"",)"
                         R"("last_modified":"",)"
                         R"("mime_type":"text/csv","session":"",)"
                         R"("start_time":0.0,"total_bytes":0.0,)"
                         R"("type":"will_download",)"
                         R"("url":"https://files.test/a.csv",)"
                         R"("url_chain":["https://files.test/a.csv"],)"
                         R"("window":1})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAppHearsHowItsDownloadGoesUntilItIsDone) {
  Hello();
  app_->Take(kOpenOwn);
  FakeDownloadControl control;
  std::optional<ElectronDownloadAnswer> answer;
  ElectronSession& session = *desk_.sessions.at("10");
  const int number =
      session.AskDownload("10", Csv(), control.GetWeakPtr(), Into(answer));
  app_->Take(R"({"type":"download_answer","download":1,"path":"/a.csv"})");
  sent_.clear();

  session.DownloadUpdated(number, {.received_bytes = 5});
  session.DownloadUpdated(
      number, {.state = ElectronDownloadState::kCompleted, .done = true});
  // Chromium may update a finished item; Electron's has said `done`.
  session.DownloadUpdated(
      number, {.state = ElectronDownloadState::kCompleted, .done = true});

  EXPECT_EQ(sent_, (Lines{ElectronDownloadUpdated(1, {.received_bytes = 5}),
                          ElectronDownloadUpdated(
                              1, {.state = ElectronDownloadState::kCompleted,
                                  .done = true})}));
}

TEST_F(ElectronAppTest, AnAppPausesResumesAndCancelsItsDownload) {
  Hello();
  app_->Take(kOpenOwn);
  FakeDownloadControl control;
  std::optional<ElectronDownloadAnswer> answer;
  ElectronSession& session = *desk_.sessions.at("10");
  const int number =
      session.AskDownload("10", Csv(), control.GetWeakPtr(), Into(answer));
  app_->Take(R"({"type":"download_answer","download":1})");
  sent_.clear();

  app_->Take(R"({"type":"download_control","download":1,"action":"pause"})");
  app_->Take(R"({"type":"download_control","download":1,"action":"resume"})");
  app_->Take(R"({"type":"download_control","download":1,"action":"cancel"})");
  session.DownloadUpdated(
      number, {.state = ElectronDownloadState::kCanceled, .done = true});
  // A download that is done ignores the app, as Electron's does.
  app_->Take(R"({"type":"download_control","download":1,"action":"resume"})");

  EXPECT_EQ(control.done,
            (std::vector<std::string>{"pause", "resume", "cancel"}));
  EXPECT_EQ(sent_.size(), 1u);
}

// A download item with what will-download reads of it.
class AppDownloadItem : public download::MockDownloadItem {
 public:
  AppDownloadItem() {
    ON_CALL(*this, GetURL()).WillByDefault(testing::ReturnRef(url_));
    ON_CALL(*this, GetUrlChain()).WillByDefault(testing::ReturnRef(chain_));
    ON_CALL(*this, GetRequestInitiator())
        .WillByDefault(testing::ReturnRef(initiator_));
    ON_CALL(*this, GetLastModifiedTime())
        .WillByDefault(testing::ReturnRef(empty_));
    ON_CALL(*this, GetETag()).WillByDefault(testing::ReturnRef(empty_));
  }

 private:
  const GURL url_{"https://files.test/a.csv"};
  const std::vector<GURL> chain_{url_};
  const std::optional<url::Origin> initiator_;
  const std::string empty_;
};

TEST_F(ElectronAppTest, ADownloadItsAppPlacesLeavesThePickersFolder) {
  Hello();
  app_->Take(kOpenOwn);
  testing::NiceMock<AppDownloadItem> item;
  MarkElectronDownload(item, desk_.sessions.at("10"), "10");
  std::optional<ElectronDownloadAnswer> answer;

  AskElectronAppWhereDownloadGoes(item, base::FilePath("/home/me/a.csv"),
                                  Into(answer));
  EXPECT_FALSE(ElectronAppPlacedDownload(item));
  // Claude stages its downloads in a folder of its own.
  app_->Take(R"({"type":"download_answer","download":1,)"
             R"("path":"/home/me/.config/Claude/downloads-under-way/0b5e"})");

  EXPECT_TRUE(answer.has_value());
  EXPECT_TRUE(ElectronAppPlacedDownload(item));
}

TEST_F(ElectronAppTest, ADownloadTheUserPlacesMovesThePickersFolder) {
  Hello();
  app_->Take(kOpenOwn);
  testing::NiceMock<AppDownloadItem> item;
  MarkElectronDownload(item, desk_.sessions.at("10"), "10");
  std::optional<ElectronDownloadAnswer> answer;
  testing::NiceMock<AppDownloadItem> unmarked;

  AskElectronAppWhereDownloadGoes(item, base::FilePath("/home/me/a.csv"),
                                  Into(answer));
  // The app said nowhere: the user's picker asks.
  app_->Take(R"({"type":"download_answer","download":1})");

  EXPECT_TRUE(answer.has_value());
  EXPECT_FALSE(ElectronAppPlacedDownload(item));
  EXPECT_FALSE(ElectronAppPlacedDownload(unmarked));
}

TEST_F(ElectronAppTest, ADownloadThatIsGoneIgnoresTheApp) {
  Hello();
  app_->Take(kOpenOwn);
  std::optional<ElectronDownloadAnswer> answer;
  {
    FakeDownloadControl control;
    desk_.sessions.at("10")->AskDownload("10", Csv(), control.GetWeakPtr(),
                                         Into(answer));
  }
  sent_.clear();

  app_->Take(R"({"type":"download_control","download":1,"action":"cancel"})");

  EXPECT_EQ(sent_, Lines{});
  // Its end answers the download, into `answer`.
  app_.reset();
}

TEST_F(ElectronAppTest, ADownloadAnswerOrControlForNoDownloadIsRefused) {
  Hello();
  app_->Take(kOpenOwn);
  FakeDownloadControl control;
  std::optional<ElectronDownloadAnswer> answer;
  desk_.sessions.at("10")->AskDownload("10", Csv(), control.GetWeakPtr(),
                                       Into(answer));
  app_->Take(R"({"type":"download_answer","download":1})");
  sent_.clear();

  // Answered once already.
  app_->Take(R"({"type":"download_answer","download":1,"cancel":true})");
  app_->Take(R"({"type":"download_control","download":4,"action":"pause"})");

  EXPECT_EQ(sent_, (Lines{R"({"type":"refused","why":"no download is )"
                          R"(waiting for answer 1"})"
                          "\n",
                          R"({"type":"refused","why":"no download is )"
                          R"(numbered 4"})"
                          "\n"}));
}

TEST_F(ElectronAppTest, AnAppThatGoesCancelsTheDownloadsItNeverPlaced) {
  Hello();
  app_->Take(kOpenOwn);
  FakeDownloadControl control;
  std::optional<ElectronDownloadAnswer> answer;
  desk_.sessions.at("10")->AskDownload("10", Csv(), control.GetWeakPtr(),
                                       Into(answer));

  app_.reset();

  EXPECT_EQ(answer, (ElectronDownloadAnswer{.download = 1, .cancel = true}));
}

TEST_F(ElectronAppTest, ASessionCallGetsTheCookiesItsFilterMatches) {
  Hello();
  desk_.cookies = {{.name = "a", .value = "1", .domain = "a.test"},
                   {.name = "b", .value = "2", .domain = "b.test"}};

  app_->Take(R"({"type":"session_call","call":1,"session":"persist:work",)"
             R"("method":"cookies_get","filter":{"url":"https://a.test/",)"
             R"("domain":"a.test"}})");

  EXPECT_EQ(desk_.calls,
            Lines{"get cookies in electron-claude:work for https://a.test/"});
  EXPECT_EQ(sent_, Lines{"{\"call\":1,\"result\":[{\"domain\":\"a.test\","
                         "\"hostOnly\":false,\"httpOnly\":false,\"name\":\"a\","
                         "\"path\":\"\",\"sameSite\":\"unspecified\","
                         "\"secure\":false,\"session\":true,\"value\":\"1\"}],"
                         "\"type\":\"session_result\"}\n"});
}

TEST_F(ElectronAppTest, AWatchedSessionsCookieChangesReachTheApp) {
  Hello();

  app_->Take(R"({"type":"session_call","call":1,"session":"persist:work",)"
             R"("method":"cookies_watch"})");
  app_->Take(R"({"type":"session_call","call":2,"session":"persist:work",)"
             R"("method":"cookies_watch"})");
  desk_.cookie_changed.Run(
      {.cookie = {.name = "lc", .value = "1", .domain = ".a.test"},
       .cause = electron_wire::CookieChangeCause::kInserted});

  // Watching twice is watching once.
  EXPECT_EQ(desk_.calls, Lines{"watch cookies in electron-claude:work"});
  EXPECT_EQ(sent_,
            (Lines{"{\"call\":1,\"result\":null,\"type\":\"session_result\"}\n",
                   "{\"call\":2,\"result\":null,\"type\":\"session_result\"}\n",
                   "{\"cause\":\"inserted\",\"cookie\":{\"domain\":\".a.test\","
                   "\"hostOnly\":false,\"httpOnly\":false,\"name\":\"lc\","
                   "\"path\":\"\",\"sameSite\":\"unspecified\","
                   "\"secure\":false,\"session\":true,\"value\":\"1\"},"
                   "\"removed\":false,\"session\":\"persist:work\","
                   "\"type\":\"cookie_changed\"}\n"}));
}

TEST_F(ElectronAppTest, ASessionCallSaysWhyACookieWasNotSet) {
  Hello();
  desk_.cookie_refusal = "the cookie's domain is not the URL's";

  app_->Take(
      R"({"type":"session_call","call":2,"session":"","method":"cookies_set",)"
      R"("details":{"url":"https://a.test/","name":"n"}})");
  desk_.cookie_refusal.reset();
  app_->Take(
      R"({"type":"session_call","call":3,"session":"","method":"cookies_set",)"
      R"("details":{"url":"https://a.test/","name":"m"}})");

  EXPECT_EQ(desk_.calls, (Lines{"set cookie n in electron-claude",
                                "set cookie m in electron-claude"}));
  EXPECT_EQ(sent_, (Lines{"{\"call\":2,\"error\":\"the cookie's domain is not "
                          "the URL's\",\"type\":\"session_result\"}\n",
                          "{\"call\":3,\"result\":null,"
                          "\"type\":\"session_result\"}\n"}));
}

TEST_F(ElectronAppTest, ASessionCallIsAnsweredOnceTheDeskIsDone) {
  Hello();

  app_->Take(R"({"type":"session_call","call":4,"session":"",)"
             R"("method":"clear_storage_data"})");
  EXPECT_EQ(sent_, Lines{});
  std::move(desk_.waiting).Run();

  EXPECT_EQ(desk_.calls, Lines{"clear storage in electron-claude"});
  EXPECT_EQ(
      sent_,
      Lines{"{\"call\":4,\"result\":null,\"type\":\"session_result\"}\n"});
}

TEST_F(ElectronAppTest, AUserAgentReachesTheSessionsWindowsAndItsNewOnes) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("session":"persist:work"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  desk_.calls.clear();
  sent_.clear();

  app_->Take(R"({"type":"session_call","call":5,"session":"persist:work",)"
             R"("method":"set_user_agent","user_agent":"Claude/1"})");

  EXPECT_EQ(desk_.calls, Lines{"user agent 10 Claude/1"});
  EXPECT_EQ(
      sent_,
      Lines{"{\"call\":5,\"result\":null,\"type\":\"session_result\"}\n"});
  // A window opened later finds it on its session, before it loads.
  EXPECT_EQ(desk_.sessions.at("10")->user_agent(), "Claude/1");
  EXPECT_EQ(desk_.sessions.at("11")->user_agent(), "");
}

TEST_F(ElectronAppTest, TheFallbackReachesSessionsWithoutTheirOwnUserAgent) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("session":"persist:work"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  app_->Take(R"({"type":"session_call","call":5,"session":"persist:work",)"
             R"("method":"set_user_agent","user_agent":"Claude/1"})");
  desk_.calls.clear();
  sent_.clear();

  app_->Take(
      R"({"type":"set_user_agent_fallback","user_agent":"Slack/4 Electron/45"})");

  EXPECT_EQ(desk_.calls, Lines{"user agent 11 Slack/4 Electron/45"});
  EXPECT_EQ(sent_, Lines{});
  EXPECT_EQ(desk_.sessions.at("10")->user_agent(), "Claude/1");
  EXPECT_EQ(desk_.sessions.at("11")->user_agent(), "Slack/4 Electron/45");
}

TEST_F(ElectronAppTest, ASessionsEmptyUserAgentGivesItsWindowsTheFallback) {
  Hello();
  app_->Take(
      R"({"type":"set_user_agent_fallback","user_agent":"Slack/4 Electron/45"})");
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("session":"persist:work"})");
  app_->Take(R"({"type":"session_call","call":5,"session":"persist:work",)"
             R"("method":"set_user_agent","user_agent":"Claude/1"})");
  desk_.calls.clear();

  app_->Take(R"({"type":"session_call","call":6,"session":"persist:work",)"
             R"("method":"set_user_agent","user_agent":""})");

  // As a window opened now would.
  EXPECT_EQ(desk_.calls, Lines{"user agent 10 Slack/4 Electron/45"});
  EXPECT_EQ(desk_.sessions.at("10")->user_agent(), "Slack/4 Electron/45");
}

TEST_F(ElectronAppTest, ABadSessionCallIsAnsweredWithWhy) {
  Hello();

  app_->Take(R"({"type":"session_call","call":6,"session":"",)"
             R"("method":"cookies_remove"})");
  app_->Take(R"({"type":"session_call","call":7,"session":"persist:",)"
             R"("method":"clear_cache"})");

  EXPECT_EQ(desk_.calls, Lines{});
  EXPECT_EQ(
      sent_,
      (Lines{"{\"call\":6,\"error\":\"session_call: has no `name`\","
             "\"type\":\"session_result\"}\n",
             "{\"call\":7,\"error\":\"a partition of \\\"persist:\\\" "
             "names no partition to keep\",\"type\":\"session_result\"}\n"}));
}

// window.open in window 1's page, with noopener: no handle on it.
constexpr char kAskedLine[] =
    R"({"ask":1,"disposition":"new-window","features":"width=500",)"
    R"("frame_name":"popup","keeps_opener":false,)"
    R"("referrer":"https://a.test/",)"
    R"("type":"window_open","url":"https://b.test/","window":1})"
    "\n";

ElectronWindowOpenDetails AskedDetails() {
  return {.url = GURL("https://b.test/"),
          .frame_name = "popup",
          .features = "width=500",
          .disposition = "new-window",
          .referrer = GURL("https://a.test/")};
}

TEST_F(ElectronAppTest, APagesNewWindowAsksTheApp) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();

  desk_.pages.at("10").window_opening.Run(AskedDetails(), nullptr);

  EXPECT_EQ(sent_, Lines{kAskedLine});
}

TEST_F(ElectronAppTest, ANewWindowItsOpenerHoldsSaysSo) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();

  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));

  EXPECT_EQ(
      sent_,
      Lines{R"({"ask":1,"disposition":"new-window","features":"width=500",)"
            R"("frame_name":"popup","keeps_opener":true,)"
            R"("referrer":"https://a.test/",)"
            R"("type":"window_open","url":"https://b.test/","window":1})"
            "\n"});
}

TEST_F(ElectronAppTest, ADeniedWindowClosesAndNothingOpens) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));
  desk_.calls.clear();
  sent_.clear();

  app_->Take(R"({"type":"window_open_answer","ask":1,"action":"deny"})");

  EXPECT_EQ(desk_.calls, Lines{"destroy held popup"});
  EXPECT_TRUE(sent_.empty());
}

TEST_F(ElectronAppTest, AnAllowedNoopenerWindowOpensWhereThePageAsked) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(AskedDetails(), nullptr);
  desk_.calls.clear();
  sent_.clear();

  app_->Take(
      R"({"type":"window_open_answer","ask":1,"action":"allow","window":2,)"
      R"("title":"B"})");

  EXPECT_EQ(desk_.calls,
            Lines{"open https://b.test/ as com.anthropic.Claude titled B"});
  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_opened\",\"window\":2}\n"});
}

TEST_F(ElectronAppTest, AnAllowedHeldWindowBecomesTheAppsWindow) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));
  desk_.calls.clear();
  sent_.clear();

  app_->Take(
      R"({"type":"window_open_answer","ask":1,"action":"allow","window":2,)"
      R"json("preload":"p()","hidden":true})json");
  app_->Take(R"({"type":"focus_window","window":2,"focused":false})");

  EXPECT_EQ(desk_.calls,
            (Lines{"adopt popup as com.anthropic.Claude with p() hidden",
                   "focus 11"}));
  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_opened\",\"window\":2}\n"});
}

// The desk lists a window as it adopts it, titled by its opener or not.
TEST_F(ElectronAppTest, AHeldWindowTitledBeforeItOpenedSaysSo) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));
  const std::vector<ListedBrowserWindow> listing = {
      {.id = "10", .title = "Claude"}, {.id = "11", .title = "Huddle"}};
  ListBrowserWindows(this, listing);
  base::ScopedClosureRunner unlist(
      base::BindLambdaForTesting([this] { ListBrowserWindows(this, {}); }));
  sent_.clear();

  app_->Take(
      R"({"type":"window_open_answer","ask":1,"action":"allow","window":2})");
  EXPECT_EQ(sent_,
            (Lines{"{\"type\":\"window_opened\",\"window\":2}\n",
                   "{\"title\":\"Huddle\",\"type\":\"title_changed\","
                   "\"window\":2}\n"}));

  // Known now: listed again, it says nothing.
  sent_.clear();
  app_->Listed(listing);
  EXPECT_EQ(sent_, Lines{"{\"title\":\"Claude\",\"type\":\"title_changed\","
                         "\"window\":1}\n"});
}

TEST_F(ElectronAppTest, AHeldWindowStaysInItsOpenersSession) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));
  desk_.calls.clear();
  sent_.clear();

  app_->Take(
      R"({"type":"window_open_answer","ask":1,"action":"allow","window":2,)"
      R"("session":"persist:other"})");

  EXPECT_EQ(sent_, Lines{R"({"type":"window_refused","why":"a window its )"
                         R"(opener keeps a handle on is in the opener's )"
                         R"(session, \"\", not \"persist:other\"",)"
                         R"("window":2})"
                         "\n"});
  EXPECT_EQ(desk_.calls, Lines{"destroy held popup"});
}

TEST_F(ElectronAppTest, AWindowOpenAnswerNobodyWaitsForIsRefused) {
  Hello();

  app_->Take(R"({"type":"window_open_answer","ask":4,"action":"deny"})");

  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"no new window is )"
                         R"(waiting for answer 4"})"
                         "\n"});
}

TEST_F(ElectronAppTest, AnAppThatGoesClosesTheWindowsItWasAskedAbout) {
  Hello();
  app_->Take(kOpenOwn);
  desk_.pages.at("10").window_opening.Run(
      AskedDetails(), std::make_unique<FakeHeldPage>("popup", desk_.calls));
  desk_.calls.clear();

  app_.reset();

  EXPECT_EQ(desk_.calls, (Lines{"close 10", "destroy held popup",
                                "end session electron-claude"}));
}

TEST_F(ElectronAppTest, APageRequestReachesItsWindowsPage) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();

  app_->Take(R"({"type":"set_audio_muted","window":1,"muted":true})");

  ASSERT_EQ(desk_.asked.size(), 1u);
  EXPECT_EQ(desk_.asked[0].first, "10");
  EXPECT_EQ(desk_.asked[0].second,
            ElectronPageAction(ElectronSetAudioMuted{.muted = true}));
  EXPECT_EQ(sent_, Lines{});
}

TEST_F(ElectronAppTest, APageThatRefusesARequestSaysWhy) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();
  desk_.page_refusal = "no key waits for answer 3";

  app_->Take(R"({"type":"input_answer","window":1,"ask":3,"prevent":false})");

  EXPECT_EQ(sent_, Lines{"{\"type\":\"window_refused\",\"why\":\"no key "
                         "waits for answer 3\",\"window\":1}\n"});
}

TEST_F(ElectronAppTest, APageReportReachesTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  sent_.clear();

  desk_.pages.at("10").reported.Run(ElectronAudible{.audible = true});

  EXPECT_EQ(sent_, Lines{"{\"audible\":true,\"type\":\"audible\","
                         "\"window\":1}\n"});
}

TEST_F(ElectronAppTest, AWindowOpensWithoutWebSecurityWhenItsAppAsks) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("web_security":false})");

  EXPECT_EQ(desk_.calls,
            Lines{"open https://a.test/ as com.anthropic.Claude without web "
                  "security"});
}

TEST_F(ElectronAppTest, AWindowOpensWithoutScriptsWhenItsAppAsks) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("javascript":false})");

  EXPECT_EQ(
      desk_.calls,
      Lines{"open https://a.test/ as com.anthropic.Claude without scripts"});
}

TEST_F(ElectronAppTest, ASandboxedPreloadRunsInItsPagesWorldWhenItsAppAsks) {
  Hello();

  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("preload":"1","context_isolation":false})");

  EXPECT_EQ(desk_.calls,
            Lines{"open https://a.test/ as com.anthropic.Claude with 1 in its "
                  "page's world"});
}

TEST_F(ElectronAppTest, APagesOwnUserAgentOutlastsItsSessionsAndTheFallback) {
  Hello();
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/",)"
             R"("user_agent":"Mine/1"})");
  app_->Take(R"({"type":"open_window","window":2,"url":"https://a.test/"})");
  EXPECT_EQ(
      desk_.calls,
      (Lines{"open https://a.test/ as com.anthropic.Claude as agent Mine/1",
             "open https://a.test/ as com.anthropic.Claude"}));
  desk_.calls.clear();

  app_->Take(R"({"type":"session_call","call":5,"session":"",)"
             R"("method":"set_user_agent","user_agent":"Claude/1"})");
  app_->Take(
      R"({"type":"set_user_agent_fallback","user_agent":"Slack/4 Electron/45"})");

  EXPECT_EQ(desk_.calls, Lines{"user agent 11 Claude/1"});
}

TEST_F(ElectronAppTest, APagesUserAgentGoesBackToItsSessionsWhenEmptied) {
  Hello();
  app_->Take(R"({"type":"session_call","call":5,"session":"",)"
             R"("method":"set_user_agent","user_agent":"Claude/1"})");
  app_->Take(R"({"type":"open_window","window":1,"url":"https://a.test/"})");
  desk_.calls.clear();

  app_->Take(
      R"({"type":"set_page_user_agent","window":1,"user_agent":"Mine/1"})");
  app_->Take(R"({"type":"set_page_user_agent","window":1,"user_agent":""})");

  EXPECT_EQ(desk_.calls,
            (Lines{"user agent 10 Mine/1", "user agent 10 Claude/1"}));
  EXPECT_TRUE(desk_.asked.empty());
}

template <typename T>
base::OnceCallback<void(T)> IntoAny(std::optional<T>& got) {
  return base::BindOnce([](std::optional<T>* into, T value) { *into = value; },
                        &got);
}

TEST_F(ElectronAppTest, ASignInIsAnsweredByTheAppsListeners) {
  Hello();
  app_->Take(kOpenOwn);
  sent_.clear();
  std::optional<ElectronLoginAnswer> page;
  std::optional<ElectronLoginAnswer> proxy;

  desk_.sessions.at("10")->AskToSignIn("10",
                                       {.url = GURL("https://a.test/"),
                                        .scheme = "basic",
                                        .host = "a.test",
                                        .port = 443,
                                        .realm = "r"},
                                       IntoAny(page));
  desk_.sessions.at("10")->AskToSignIn(std::nullopt,
                                       {.url = GURL("https://b.test/"),
                                        .is_proxy = true,
                                        .scheme = "basic",
                                        .host = "proxy.test",
                                        .port = 3128},
                                       IntoAny(proxy));
  app_->Take(R"({"type":"login_answer","ask":2,"action":"default"})");
  app_->Take(R"({"type":"login_answer","ask":1,"action":"sign_in",)"
             R"("username":"me","password":"pw"})");

  ASSERT_EQ(sent_.size(), 2u);
  EXPECT_TRUE(sent_[0].contains(R"("window":1)")) << sent_[0];
  EXPECT_FALSE(sent_[1].contains(R"("window")")) << sent_[1];
  EXPECT_EQ(page, (ElectronLoginAnswer{.action = ElectronLoginAction::kSignIn,
                                       .username = u"me",
                                       .password = u"pw"}));
  EXPECT_EQ(proxy,
            (ElectronLoginAnswer{.action = ElectronLoginAction::kDefault}));
}

TEST_F(ElectronAppTest, AnAnswerOfTheWrongKindOrForNothingIsRefused) {
  Hello();
  app_->Take(kOpenOwn);
  std::optional<bool> allowed;
  desk_.sessions.at("10")->AskAboutCertificateError(
      "10",
      {.url = GURL("https://a.test/"), .error = "net::ERR_CERT_DATE_INVALID"},
      IntoAny(allowed));
  sent_.clear();

  app_->Take(R"({"type":"login_answer","ask":1,"action":"cancel"})");
  app_->Take(R"({"type":"certificate_answer","ask":9,"allow":true})");
  app_->Take(R"({"type":"certificate_answer","ask":1,"allow":true})");

  EXPECT_EQ(sent_, (Lines{R"({"type":"refused","why":"answer 1 is for )"
                          R"(another kind of question"})"
                          "\n",
                          R"({"type":"refused","why":"no sign-in or )"
                          R"(certificate question is waiting for answer 9"})"
                          "\n"}));
  EXPECT_EQ(allowed, true);
}

TEST_F(ElectronAppTest, AClientCertificateNeverOfferedGoesOnWithNone) {
  Hello();
  app_->Take(kOpenOwn);
  std::optional<std::optional<int>> chosen;
  desk_.sessions.at("10")->AskForClientCertificate(
      "10",
      {.host_and_port = "a.test:443",
       .chains = {{electron_wire::Certificate{.subjectName = "one"}}}},
      IntoAny(chosen));
  sent_.clear();

  app_->Take(R"({"type":"client_certificate_answer","ask":1,"certificate":1})");

  EXPECT_EQ(sent_, Lines{R"({"type":"refused","why":"answer 1 chose )"
                         R"(certificate 1 of 1 offered"})"
                         "\n"});
  EXPECT_EQ(chosen,
            std::optional<std::optional<int>>(std::in_place, std::nullopt));
}

TEST_F(ElectronAppTest, AnAppThatGoesCancelsItsSignInsAndRefusesCertificates) {
  Hello();
  app_->Take(kOpenOwn);
  ElectronSession& session = *desk_.sessions.at("10");
  std::optional<ElectronLoginAnswer> login;
  std::optional<bool> allowed;
  std::optional<std::optional<int>> chosen;
  session.AskToSignIn("10", {.url = GURL("https://a.test/")}, IntoAny(login));
  session.AskAboutCertificateError("10", {.url = GURL("https://a.test/")},
                                   IntoAny(allowed));
  session.AskForClientCertificate("10", {.host_and_port = "a.test:443"},
                                  IntoAny(chosen));

  app_.reset();

  EXPECT_EQ(login,
            (ElectronLoginAnswer{.action = ElectronLoginAction::kCancel}));
  EXPECT_EQ(allowed, false);
  EXPECT_EQ(chosen,
            std::optional<std::optional<int>>(std::in_place, std::nullopt));
}

TEST_F(ElectronAppTest, AWindowThatClosesDropsItsPagesQuestions) {
  Hello();
  app_->Take(kOpenOwn);
  app_->Take(R"({"type":"permission_handler","session":"","handle":true})");
  ElectronSession& session = *desk_.sessions.at("10");
  std::optional<bool> granted;
  std::optional<ElectronLoginAnswer> login;
  std::optional<bool> allowed;
  std::optional<std::optional<int>> chosen;
  // A sign-in of no window's page, which the app may still answer.
  std::optional<ElectronLoginAnswer> background;
  session.AskPermission(
      "10", {.permission = "media", .requesting_url = GURL("https://a.test/")},
      Into(granted));
  session.AskToSignIn("10", {.url = GURL("https://a.test/")}, IntoAny(login));
  session.AskAboutCertificateError("10", {.url = GURL("https://a.test/")},
                                   IntoAny(allowed));
  session.AskForClientCertificate("10", {.host_and_port = "a.test:443"},
                                  IntoAny(chosen));
  session.AskToSignIn(std::nullopt, {.url = GURL("https://a.test/")},
                      IntoAny(background));
  app_->Listed({});
  sent_.clear();

  app_->Take(R"({"type":"permission_answer","ask":1,"granted":true})");
  app_->Take(R"({"type":"login_answer","ask":1,"action":"cancel"})");
  app_->Take(R"({"type":"certificate_answer","ask":2,"allow":true})");
  app_->Take(R"({"type":"client_certificate_answer","ask":3})");
  app_->Take(R"({"type":"login_answer","ask":4,"action":"cancel"})");

  EXPECT_TRUE(sent_.empty());
  EXPECT_EQ(granted, std::nullopt);
  EXPECT_EQ(login, std::nullopt);
  EXPECT_EQ(allowed, std::nullopt);
  EXPECT_EQ(chosen, std::nullopt);
  EXPECT_EQ(background,
            (ElectronLoginAnswer{.action = ElectronLoginAction::kCancel}));
}

TEST_F(ElectronAppTest, ANetworkSessionCallIsTheDesksToAnswer) {
  Hello();

  app_->Take(R"({"type":"session_call","call":3,"session":"persist:work",)"
             R"("method":"clear_auth_cache"})");

  EXPECT_EQ(desk_.calls, Lines{"network call 1 in electron-claude:work"});
  EXPECT_EQ(sent_, Lines{R"({"call":3,"result":"done",)"
                         R"("type":"session_result"})"
                         "\n"});
}

TEST_F(ElectronAppTest,
       AWatchOnServiceWorkersGivesTheRunningOnesThenEachChange) {
  Hello();
  desk_.running_workers = {{.version_id = 2,
                            .scope = GURL("https://a.test/"),
                            .script_url = GURL("https://a.test/sw.js"),
                            .render_process_id = 7}};

  app_->Take(R"({"type":"session_call","call":1,"session":"",)"
             R"("method":"service_workers_watch"})");
  app_->Take(R"({"type":"session_call","call":2,"session":"",)"
             R"("method":"service_workers_watch"})");
  desk_.service_worker_changed.Run(
      ElectronServiceWorkerRegistered{.scope = GURL("https://a.test/")});

  EXPECT_EQ(desk_.calls, Lines{"watch service workers in electron-claude"});
  const std::string running =
      R"([{"render_process_id":7,"scope":"https://a.test/",)"
      R"("script_url":"https://a.test/sw.js","version_id":2}])";
  EXPECT_EQ(sent_, (Lines{base::StrCat({R"({"call":1,"result":)", running,
                                        R"(,"type":"session_result"})", "\n"}),
                          base::StrCat({R"({"call":2,"result":)", running,
                                        R"(,"type":"session_result"})", "\n"}),
                          R"({"scope":"https://a.test/","session":"",)"
                          R"("type":"service_worker_registration_completed"})"
                          "\n"}));
}

}  // namespace

TEST_F(ElectronAppTest, APageCallReachesTheDeskAndItsAnswerTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"page_call","window":3,"call":1,"method":"insert_css",)"
             R"("css":"a{}","user":true})");
  app_->Take(R"({"type":"page_call","window":3,"call":2,)"
             R"("method":"reload_ignoring_cache"})");
  ASSERT_EQ(desk_.calls, (Lines{"page call 10", "page call 10"}));
  // A method is move-only, so the list is checked one by one.
  ASSERT_EQ(desk_.page_methods.size(), 2u);
  EXPECT_EQ(desk_.page_methods[0],
            ElectronPageMethod(ElectronInsertCss{.css = "a{}", .user = true}));
  EXPECT_EQ(desk_.page_methods[1],
            ElectronPageMethod(ElectronReloadIgnoringCache{}));
  std::move(desk_.page_answers[1]).Run(base::unexpected("no"));
  std::move(desk_.page_answers[0]).Run(base::Value("key"));

  EXPECT_EQ(sent_,
            (Lines{"{\"call\":2,\"error\":\"no\",\"type\":\"page_result\","
                   "\"window\":3}\n",
                   "{\"call\":1,\"result\":\"key\",\"type\":\"page_result\","
                   "\"window\":3}\n"}));
}

TEST_F(ElectronAppTest, APageCallTheEngineCantMakeFailsAsThatCall) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  sent_.clear();
  desk_.calls.clear();

  app_->Take(R"({"type":"page_call","window":3,"call":1,"method":"fly"})");
  app_->Take(R"({"type":"page_call","window":4,"call":2,)"
             R"("method":"reload_ignoring_cache"})");

  EXPECT_TRUE(desk_.calls.empty());
  EXPECT_EQ(sent_,
            (Lines{"{\"call\":1,\"error\":\"page_call: has a `method` of "
                   "`fly`, which this engine does not read\","
                   "\"type\":\"page_result\",\"window\":3}\n",
                   "{\"call\":2,\"error\":\"window 4 is not open\","
                   "\"type\":\"page_result\",\"window\":4}\n"}));
}

TEST_F(ElectronAppTest, APagesDevToolsEventsReachTheApp) {
  Hello();
  app_->Take(R"({"type":"open_window","window":3,"url":"https://a.test/"})");
  ElectronPageCalls page = desk_.pages.at("10");
  sent_.clear();

  page.devtools_event.Run({.method = "Page.screencastFrame",
                           .params = base::DictValue().Set("sessionId", 1)});
  page.debugger_detached.Run("target closed");
  EXPECT_EQ(sent_, (Lines{"{\"method\":\"Page.screencastFrame\",\"params\":"
                          "{\"sessionId\":1},\"type\":\"devtools_event\","
                          "\"window\":3}\n",
                          "{\"reason\":\"target closed\",\"type\":"
                          "\"debugger_detached\",\"window\":3}\n"}));
  // A window that closed says nothing more.
  app_->Listed({});
  sent_.clear();
  page.devtools_event.Run({.method = "Page.screencastFrame"});
  page.debugger_detached.Run("target closed");

  EXPECT_TRUE(sent_.empty());
}

namespace {

using ::testing::AllOf;
using ::testing::ElementsAre;
using ::testing::HasSubstr;
using ::testing::IsEmpty;
using ::testing::Not;

// A network that asks the app about a request's headers.
class ElectronHeadersTest : public ElectronAppTest {
 protected:
  void Answer(const std::string& line) {
    app_->Take(line);
    environment_.RunUntilIdle();
  }

  // The network asks about the headers it is about to send to `url`.
  void AskAboutSending(const GURL& url, const std::string& cookie) {
    net::HttpRequestHeaders headers;
    headers.SetHeader("Cookie", cookie);
    network_headers_->OnBeforeSendHeaders(
        url, headers,
        base::BindLambdaForTesting(
            [this](int32_t error,
                   const std::optional<net::HttpRequestHeaders>& changed,
                   std::optional<base::DictValue>) {
              EXPECT_EQ(error, net::OK);
              told_.push_back(changed->ToString());
            }));
    environment_.RunUntilIdle();
  }

  // The same for the headers it got, `lines`.
  void AskAboutReceived(const std::string& lines) {
    network_headers_->OnHeadersReceived(
        net::HttpUtil::AssembleRawHeaders(lines), net::IPEndPoint(),
        std::nullopt,
        base::BindLambdaForTesting(
            [this](int32_t error, const std::optional<std::string>& changed,
                   const std::optional<GURL>&) {
              EXPECT_EQ(error, net::OK);
              told_.push_back(
                  changed.has_value()
                      ? net::HttpUtil::ConvertHeadersBackToHTTPResponse(
                            *changed)
                      : "as they were");
            }));
    environment_.RunUntilIdle();
  }

  base::test::TaskEnvironment environment_;
  // What the network was told of the headers it asked about.
  Lines told_;
  mojo::Remote<network::mojom::TrustedHeaderClient> network_headers_;
};

// The page's end of a WebSocket: writes down how its handshake went.
class FakePage final : public network::mojom::WebSocketHandshakeClient {
 public:
  mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> Remote() {
    return receiver_.BindNewPipeAndPassRemote();
  }
  void Close() { receiver_.reset(); }

  // network::mojom::WebSocketHandshakeClient:
  void OnOpeningHandshakeStarted(
      network::mojom::WebSocketHandshakeRequestPtr request) override {}
  void OnFailure(const std::string& message,
                 int net_error,
                 int response_code) override {
    went.push_back(message + net::ErrorToString(net_error));
  }
  void OnConnectionEstablished(
      mojo::PendingRemote<network::mojom::WebSocket> socket,
      mojo::PendingReceiver<network::mojom::WebSocketClient> client_receiver,
      network::mojom::WebSocketHandshakeResponsePtr response,
      mojo::ScopedDataPipeConsumerHandle readable,
      mojo::ScopedDataPipeProducerHandle writable) override {
    went.push_back("open");
  }

  Lines went;

 private:
  mojo::Receiver<network::mojom::WebSocketHandshakeClient> receiver_{this};
};

class ElectronWebSocketTest : public ElectronHeadersTest {
 protected:
  void Listen(const std::string& events) {
    Hello();
    app_->Take(R"({"type":"web_request_listen","session":"","events":[)" +
               events + "]}");
    sent_.clear();
  }

  void Open() {
    StartElectronWebSocket(
        app_->SessionIn({.name = "electron-claude", .persist = true}),
        std::nullopt, {.process = 4, .routing = 2}, /*main_frame=*/true,
        base::BindOnce(&ElectronWebSocketTest::Connect, base::Unretained(this)),
        GURL("wss://a.test/live"), "Claude/1.0", page_.Remote());
    environment_.RunUntilIdle();
  }

  void AskToOpen() { AskAboutSending(GURL("wss://a.test/live"), "id=1"); }
  void AskAboutOpening() {
    AskAboutReceived("HTTP/1.1 101 Switching Protocols\nx-server: b\n\n");
  }

  // The network's answer to the handshake.
  void Accept() {
    auto response = network::mojom::WebSocketHandshakeResponse::New();
    response->url = GURL("wss://a.test/live");
    response->http_version = net::HttpVersion(1, 1);
    response->status_code = 101;
    response->status_text = "Switching Protocols";
    response->headers.push_back(
        network::mojom::HttpHeader::New("x-server", "b"));
    mojo::ScopedDataPipeProducerHandle producer;
    mojo::ScopedDataPipeConsumerHandle consumer;
    ASSERT_EQ(mojo::CreateDataPipe(nullptr, producer, consumer),
              MOJO_RESULT_OK);
    mojo::PendingRemote<network::mojom::WebSocket> socket;
    socket_ = socket.InitWithNewPipeAndPassReceiver();
    mojo::PendingReceiver<network::mojom::WebSocketClient> client =
        client_.InitWithNewPipeAndPassReceiver();
    network_->OnConnectionEstablished(std::move(socket), std::move(client),
                                      std::move(response), std::move(consumer),
                                      std::move(producer));
    // As the network service does.
    network_.reset();
    network_headers_.reset();
    environment_.RunUntilIdle();
  }

  // The handshakes that reached the network, each its headers.
  Lines connected_;
  mojo::Remote<network::mojom::WebSocketHandshakeClient> network_;
  mojo::PendingReceiver<network::mojom::WebSocket> socket_;
  mojo::PendingRemote<network::mojom::WebSocketClient> client_;
  FakePage page_;

 private:
  void Connect(
      const GURL& url,
      std::vector<network::mojom::HttpHeaderPtr> additional_headers,
      mojo::PendingRemote<network::mojom::WebSocketHandshakeClient> network,
      mojo::PendingRemote<network::mojom::WebSocketAuthenticationHandler>,
      mojo::PendingRemote<network::mojom::TrustedHeaderClient> asked) {
    network_headers_.Bind(std::move(asked));
    std::string headers;
    for (const network::mojom::HttpHeaderPtr& header : additional_headers) {
      headers += header->name + "=" + header->value + ";";
    }
    connected_.push_back(headers);
    network_.Bind(std::move(network));
  }
};

TEST_F(ElectronWebSocketTest, OpensWithTheHeadersTheAppGivesIt) {
  Listen(R"("before_request","before_send_headers","headers_received")");

  Open();
  ASSERT_THAT(sent_, ElementsAre(AllOf(
                         HasSubstr(R"("ask":1,"event":"before_request")"),
                         HasSubstr(R"("frame":{"process":4,"routing":2})"),
                         HasSubstr(R"("main_frame":true)"),
                         HasSubstr(R"("resource_type":"webSocket")"),
                         HasSubstr(R"("url":"wss://a.test/live")"))));
  EXPECT_THAT(connected_, IsEmpty());
  Answer(R"({"type":"web_request_answer","ask":1})");
  EXPECT_THAT(connected_, ElementsAre("User-Agent=Claude/1.0;"));

  // The network's own headers, all of which the app replaces.
  AskToOpen();
  ASSERT_THAT(sent_.back(),
              AllOf(HasSubstr(R"("ask":2,"event":"before_send_headers")"),
                    HasSubstr(R"(["Cookie","id=1"])")));
  EXPECT_THAT(told_, IsEmpty());
  Answer(R"({"type":"web_request_answer","ask":2,)"
         R"("request_headers":[["x-app","a"]]})");
  EXPECT_THAT(told_, ElementsAre("x-app: a\r\n\r\n"));

  AskAboutOpening();
  ASSERT_THAT(
      sent_.back(),
      AllOf(HasSubstr(R"("ask":3,"event":"headers_received")"),
            HasSubstr(R"(["x-server","b"])"), HasSubstr(R"("status_code":101)"),
            HasSubstr("HTTP/1.1 101 Switching Protocols")));
  Answer(R"({"type":"web_request_answer","ask":3,)"
         R"("response_headers":[["x-app","c"]]})");
  EXPECT_THAT(told_.back(),
              AllOf(HasSubstr("x-app: c"), Not(HasSubstr("x-server"))));
  EXPECT_THAT(page_.went, IsEmpty());

  Accept();
  EXPECT_THAT(page_.went, ElementsAre("open"));
}

TEST_F(ElectronWebSocketTest, TellsTheListenersThatOnlyHear) {
  Listen(R"("send_headers","response_started","completed")");

  Open();
  AskToOpen();
  AskAboutOpening();
  EXPECT_THAT(told_, ElementsAre("Cookie: id=1\r\n\r\n", "as they were"));
  Accept();

  EXPECT_THAT(sent_, ElementsAre(HasSubstr(R"("event":"send_headers")"),
                                 HasSubstr(R"("event":"response_started")"),
                                 HasSubstr(R"("event":"completed")")));
}

TEST_F(ElectronWebSocketTest, FailsWhenTheAppCancelsIt) {
  Listen(R"("before_request","error_occurred")");

  Open();
  Answer(R"({"type":"web_request_answer","ask":1,"cancel":true})");

  EXPECT_THAT(connected_, IsEmpty());
  EXPECT_THAT(page_.went, ElementsAre("net::ERR_BLOCKED_BY_CLIENT"));
  EXPECT_THAT(sent_.back(),
              AllOf(HasSubstr(R"("event":"error_occurred")"),
                    HasSubstr(R"("error":"net::ERR_BLOCKED_BY_CLIENT")")));
}

TEST_F(ElectronWebSocketTest, FailsWhenTheAppCancelsItsHeaders) {
  Listen(R"("before_send_headers")");

  Open();
  AskToOpen();
  Answer(R"({"type":"web_request_answer","ask":1,"cancel":true})");

  EXPECT_THAT(told_, IsEmpty());
  EXPECT_THAT(page_.went, ElementsAre("net::ERR_BLOCKED_BY_CLIENT"));
}

TEST_F(ElectronWebSocketTest, FailsWhenTheAppCancelsTheServersAnswer) {
  Listen(R"("headers_received")");

  Open();
  AskAboutOpening();
  Answer(R"({"type":"web_request_answer","ask":1,"cancel":true})");

  EXPECT_THAT(page_.went, ElementsAre("net::ERR_BLOCKED_BY_CLIENT"));
}

TEST_F(ElectronWebSocketTest, FailsWhenTheAppGoesBeforeItAnswers) {
  Listen(R"("before_request")");

  Open();
  app_.reset();
  environment_.RunUntilIdle();

  EXPECT_THAT(connected_, IsEmpty());
  EXPECT_THAT(page_.went, ElementsAre("net::ERR_BLOCKED_BY_CLIENT"));
}

TEST_F(ElectronWebSocketTest, TellsThePageWhyTheNetworkFailedIt) {
  Listen(R"("completed","error_occurred")");

  Open();
  network_->OnFailure("refused: ", net::ERR_CONNECTION_REFUSED, -1);
  network_.reset();
  environment_.RunUntilIdle();

  EXPECT_THAT(page_.went, ElementsAre("refused: net::ERR_CONNECTION_REFUSED"));
  EXPECT_THAT(sent_, ElementsAre(HasSubstr("net::ERR_CONNECTION_REFUSED")));
}

TEST_F(ElectronWebSocketTest, ForgetsAPageThatWentWhileTheAppDecides) {
  Listen(R"("before_request")");

  Open();
  page_.Close();
  environment_.RunUntilIdle();
  Answer(R"({"type":"web_request_answer","ask":1})");

  EXPECT_THAT(connected_, IsEmpty());
}

// The page's end of a request: writes down how it went.
class FakeRequester final : public network::mojom::URLLoaderClient {
 public:
  mojo::PendingRemote<network::mojom::URLLoaderClient> Remote() {
    return receiver_.BindNewPipeAndPassRemote();
  }

  // network::mojom::URLLoaderClient:
  void OnReceiveEarlyHints(network::mojom::EarlyHintsPtr) override {}
  void OnReceiveResponse(network::mojom::URLResponseHeadPtr head,
                         mojo::ScopedDataPipeConsumerHandle,
                         std::optional<mojo_base::BigBuffer>) override {
    went.push_back(
        "response " + head->headers->GetStatusLine() + " x-app=" +
        head->headers->GetNormalizedHeader("x-app").value_or("none"));
  }
  void OnReceiveRedirect(const net::RedirectInfo& redirect_info,
                         network::mojom::URLResponseHeadPtr) override {
    went.push_back(
        "redirect " + base::NumberToString(redirect_info.status_code) + " " +
        redirect_info.new_method + " " + redirect_info.new_url.spec());
  }
  void OnUploadProgress(int64_t, int64_t, OnUploadProgressCallback) override {}
  void OnTransferSizeUpdated(int32_t) override {}
  void OnComplete(const network::URLLoaderCompletionStatus& status) override {
    went.push_back(net::ErrorToString(status.error_code));
  }

  Lines went;

 private:
  mojo::Receiver<network::mojom::URLLoaderClient> receiver_{this};
};

// The network service: writes down each load it starts or has follow a
// redirect, and holds the last one's client.
class FakeNetwork final : public network::mojom::URLLoaderFactory,
                          public network::mojom::URLLoader {
 public:
  mojo::PendingRemote<network::mojom::URLLoaderFactory> Remote() {
    return factory_.BindNewPipeAndPassRemote();
  }

  // network::mojom::URLLoaderFactory:
  void CreateLoaderAndStart(
      mojo::PendingReceiver<network::mojom::URLLoader> loader,
      int32_t request_id,
      uint32_t options,
      const network::ResourceRequest& request,
      mojo::PendingRemote<network::mojom::URLLoaderClient> to_client,
      const net::MutableNetworkTrafficAnnotationTag&) override {
    loads.push_back(
        base::StrCat({base::NumberToString(request_id), " ", request.method,
                      " ", request.url.spec(),
                      options & network::mojom::kURLLoadOptionUseHeaderClient
                          ? " asking about headers"
                          : "",
                      request.request_body ? " with a body" : "", " ",
                      request.headers.ToString()}));
    loader_.reset();
    loader_.Bind(std::move(loader));
    client.reset();
    client.Bind(std::move(to_client));
  }
  void Clone(mojo::PendingReceiver<network::mojom::URLLoaderFactory>) override {
  }

  // network::mojom::URLLoader:
  void FollowRedirect(network::HttpRequestHeadersUpdateParams,
                      const std::optional<GURL>&) override {
    loads.push_back("follow");
  }
  void SetPriority(net::RequestPriority, int32_t) override {}

  Lines loads;
  mojo::Remote<network::mojom::URLLoaderClient> client;

 private:
  mojo::Receiver<network::mojom::URLLoaderFactory> factory_{this};
  mojo::Receiver<network::mojom::URLLoader> loader_{this};
};

class ElectronWebRequestTest : public ElectronHeadersTest {
 protected:
  void TearDown() override {
    // The page goes, and its request with it.
    loader_.reset();
    environment_.RunUntilIdle();
  }

  void Listen(const std::string& events) {
    Hello();
    app_->Take(R"({"type":"web_request_listen","session":"","events":[)" +
               events + "]}");
    sent_.clear();
    headers_ = base::MakeRefCounted<ElectronRequestHeaders>(
        asks_about_headers_.BindNewPipeAndPassReceiver(),
        base::BindRepeating(&ElectronWebRequestTest::Session,
                            base::Unretained(this)),
        "10", ElectronFrame{.process = 3, .routing = 4},
        /*main_frame=*/true);
  }

  base::WeakPtr<ElectronSession> Session() {
    return app_->SessionIn({.name = "electron-claude", .persist = true});
  }

  void Start(int32_t request_id = 7) {
    network::ResourceRequest request;
    request.url = GURL("https://api.test/data");
    request.method = "POST";
    request.headers.SetHeader("x-page", "p");
    request.request_body =
        network::ResourceRequestBody::CreateFromCopyOfBytes({});
    StartElectronWebRequest(
        Session(), "10", ElectronFrame{.process = 3, .routing = 4},
        /*main_frame=*/true, request,
        {.network = network_.Remote(),
         .headers = headers_,
         .request_id = request_id,
         .options = network::mojom::kURLLoadOptionNone,
         .loader = loader_.BindNewPipeAndPassReceiver(),
         .client = page_.Remote(),
         .traffic_annotation = net::MutableNetworkTrafficAnnotationTag(
             TRAFFIC_ANNOTATION_FOR_TESTS)});
    // As a page that starts its last load and goes elsewhere.
    headers_.reset();
    environment_.RunUntilIdle();
  }

  void AskToSend(const std::string& cookie) {
    AskAboutSending(GURL("https://api.test/data"), cookie);
  }

  void Respond(const std::string& lines) {
    auto head = network::mojom::URLResponseHead::New();
    head->headers = base::MakeRefCounted<net::HttpResponseHeaders>(
        net::HttpUtil::AssembleRawHeaders(lines));
    network_.client->OnReceiveResponse(
        std::move(head), mojo::ScopedDataPipeConsumerHandle(), std::nullopt);
    environment_.RunUntilIdle();
  }

  void AskAsLoaded(int32_t request_id = 7) {
    asks_about_headers_->OnLoaderCreated(
        request_id, network_headers_.BindNewPipeAndPassReceiver());
    environment_.RunUntilIdle();
  }

  void AskAsPreflight() {
    network::ResourceRequest request;
    request.url = GURL("https://api.test/data");
    request.method = "OPTIONS";
    asks_about_headers_->OnLoaderForCorsPreflightCreated(
        request, network_headers_.BindNewPipeAndPassReceiver());
    environment_.RunUntilIdle();
  }

  scoped_refptr<ElectronRequestHeaders> headers_;
  mojo::Remote<network::mojom::TrustedURLLoaderHeaderClient>
      asks_about_headers_;
  mojo::Remote<network::mojom::URLLoader> loader_;
  FakeNetwork network_;
  FakeRequester page_;
};

TEST_F(ElectronWebRequestTest, TheAppChangesWhatTheNetworkSendsAndGets) {
  Listen(R"("before_send_headers","headers_received","response_started")");

  Start();
  // Started before the app is asked: only the network has all the headers.
  EXPECT_THAT(network_.loads,
              ElementsAre("7 POST https://api.test/data asking about headers "
                          "with a body x-page: p\r\n\r\n"));
  EXPECT_THAT(sent_, IsEmpty());

  AskAsLoaded();
  AskToSend("a=b");
  EXPECT_THAT(sent_.back(),
              AllOf(HasSubstr(R"("ask":1,"event":"before_send_headers")"),
                    HasSubstr(R"(["Cookie","a=b"])")));
  Answer(R"({"type":"web_request_answer","ask":1,)"
         R"("request_headers":[["Origin","https://app.test"]]})");
  EXPECT_THAT(told_, ElementsAre("Origin: https://app.test\r\n\r\n"));

  AskAboutReceived("HTTP/1.1 200 OK\nSet-Cookie: c=d\n\n");
  EXPECT_THAT(sent_.back(),
              AllOf(HasSubstr(R"("ask":2,"event":"headers_received")"),
                    HasSubstr(R"(["Set-Cookie","c=d"])")));
  Answer(R"({"type":"web_request_answer","ask":2,"response_headers":)"
         R"([["access-control-allow-origin","*"],["x-app","a"]]})");
  EXPECT_THAT(told_.back(), HasSubstr("access-control-allow-origin: *\r\n"));

  // The app's word stands, and it isn't asked twice.
  Respond("HTTP/1.1 200 OK\n\n");
  EXPECT_THAT(page_.went, ElementsAre("response HTTP/1.1 200 OK x-app=a"));
  EXPECT_THAT(sent_.back(), HasSubstr(R"("event":"response_started")"));
}

TEST_F(ElectronWebRequestTest, FailsWhenTheAppCancelsWhatTheNetworkAsks) {
  Listen(R"("before_send_headers")");

  Start();
  AskAsLoaded();
  AskToSend("a=b");
  Answer(R"({"type":"web_request_answer","ask":1,"cancel":true})");

  EXPECT_THAT(told_, IsEmpty());
  EXPECT_THAT(page_.went, ElementsAre("net::ERR_BLOCKED_BY_CLIENT"));
  EXPECT_FALSE(network_headers_.is_connected());
}

TEST_F(ElectronWebRequestTest, ASecondLoadUnderOneNumberEndsAlone) {
  Listen(R"("before_send_headers")");

  Start();
  AskAsLoaded();
  AskToSend("a=b");
  // Only a page that lies about its requests' numbers has two of one.
  mojo::Remote<network::mojom::TrustedHeaderClient> second;
  asks_about_headers_->OnLoaderCreated(7, second.BindNewPipeAndPassReceiver());
  environment_.RunUntilIdle();
  EXPECT_FALSE(second.is_connected());

  Answer(R"({"type":"web_request_answer","ask":1})");
  EXPECT_THAT(told_, ElementsAre("Cookie: a=b\r\n\r\n"));
}

TEST_F(ElectronWebRequestTest, ARedirectWhileTheAppAnswersIsHarmless) {
  Listen(R"("headers_received")");

  Start();
  AskAsLoaded();
  AskAboutReceived("HTTP/1.1 200 OK\n\n");
  // Another load's, under this one's number.
  net::RedirectInfo redirect;
  redirect.status_code = 302;
  redirect.new_url = GURL("https://api.test/next");
  network_.client->OnReceiveRedirect(redirect,
                                     network::mojom::URLResponseHead::New());
  environment_.RunUntilIdle();
  Answer(R"({"type":"web_request_answer","ask":1,"response_headers":)"
         R"([["access-control-allow-origin","*"]]})");

  EXPECT_THAT(told_,
              ElementsAre(HasSubstr("access-control-allow-origin: *\r\n")));
}

TEST_F(ElectronWebRequestTest, AsksAgainAfterTheNetworksRedirect) {
  Listen(R"("before_request","before_redirect")");

  Start();
  Answer(R"({"type":"web_request_answer","ask":1})");
  AskAsLoaded();
  AskToSend("a=b");
  AskAboutReceived("HTTP/1.1 302 Found\nLocation: /next\n\n");
  net::RedirectInfo redirect;
  redirect.status_code = 302;
  redirect.new_method = "GET";
  redirect.new_url = GURL("https://api.test/next");
  network_.client->OnReceiveRedirect(redirect,
                                     network::mojom::URLResponseHead::New());
  environment_.RunUntilIdle();
  EXPECT_THAT(page_.went,
              ElementsAre("redirect 302 GET https://api.test/next"));
  EXPECT_THAT(sent_.back(),
              AllOf(HasSubstr(R"("event":"before_redirect")"),
                    HasSubstr(R"("redirect_url":"https://api.test/next")"),
                    HasSubstr(R"("status_code":302)")));

  loader_->FollowRedirect({}, std::nullopt);
  environment_.RunUntilIdle();
  EXPECT_THAT(sent_.back(), HasSubstr("https://api.test/next"));
  EXPECT_EQ(network_.loads.size(), 1u);
  Answer(R"({"type":"web_request_answer","ask":2})");
  EXPECT_EQ(network_.loads.back(), "follow");
}

TEST_F(ElectronWebRequestTest, ARequestTheAppRedirectsStartsAgain) {
  Listen(R"("before_request")");

  Start();
  Answer(R"({"type":"web_request_answer","ask":1,)"
         R"("redirect_url":"https://b.test/"})");
  EXPECT_THAT(page_.went, ElementsAre("redirect 307 POST https://b.test/"));
  EXPECT_THAT(network_.loads, IsEmpty());

  loader_->FollowRedirect({}, std::nullopt);
  environment_.RunUntilIdle();
  Answer(R"({"type":"web_request_answer","ask":2})");
  EXPECT_THAT(network_.loads,
              ElementsAre("7 POST https://b.test/ asking about headers "
                          "with a body x-page: p\r\n\r\n"));
}

// Numbered 0, as a download is, it can't be asked about its headers.
TEST_F(ElectronWebRequestTest, TheAppRedirectsAResponse) {
  Listen(R"("before_send_headers","headers_received")");

  Start(/*request_id=*/0);
  EXPECT_THAT(sent_.back(), HasSubstr(R"(["x-page","p"])"));
  Answer(R"({"type":"web_request_answer","ask":1,)"
         R"("request_headers":[["x-app","a"]]})");
  EXPECT_THAT(network_.loads,
              ElementsAre("0 POST https://api.test/data with a body "
                          "x-app: a\r\n\r\n"));

  Respond("HTTP/1.1 200 OK\n\n");
  Answer(R"({"type":"web_request_answer","ask":2,)"
         R"("status_line":"HTTP/1.1 303 See Other",)"
         R"("response_headers":[["location","/elsewhere"]]})");
  EXPECT_THAT(page_.went,
              ElementsAre("redirect 303 GET https://api.test/elsewhere"));

  loader_->FollowRedirect({}, std::nullopt);
  environment_.RunUntilIdle();
  Answer(R"({"type":"web_request_answer","ask":3})");
  // Without the body, as it is a GET now.
  EXPECT_THAT(network_.loads.back(),
              HasSubstr("0 GET https://api.test/elsewhere x-app: a"));
}

TEST_F(ElectronWebRequestTest, TheAppAnswersAPreflight) {
  Listen(R"("before_request","headers_received","completed")");

  AskAsPreflight();
  AskToSend("");
  EXPECT_THAT(
      sent_, ElementsAre(AllOf(HasSubstr(R"("ask":1,"event":"before_request")"),
                               HasSubstr(R"("method":"OPTIONS")"))));
  // Its headers wait for the app's first word.
  EXPECT_THAT(told_, IsEmpty());
  Answer(R"({"type":"web_request_answer","ask":1})");
  EXPECT_EQ(told_.size(), 1u);

  AskAboutReceived("HTTP/1.1 404 Not Found\n\n");
  Answer(R"({"type":"web_request_answer","ask":2,)"
         R"("status_line":"HTTP/1.1 200 OK","response_headers":)"
         R"([["access-control-allow-origin","*"]]})");
  EXPECT_THAT(told_.back(), HasSubstr("access-control-allow-origin: *\r\n"));
  EXPECT_THAT(sent_.back(), AllOf(HasSubstr(R"("event":"completed")"),
                                  HasSubstr(R"("status_code":200)")));

  sent_.clear();
  network_headers_.reset();
  environment_.RunUntilIdle();
  EXPECT_THAT(sent_, IsEmpty());
}

TEST_F(ElectronWebRequestTest, APreflightTheAppRedirectsFails) {
  Listen(R"("before_request","error_occurred")");

  AskAsPreflight();
  Answer(R"({"type":"web_request_answer","ask":1,)"
         R"("redirect_url":"https://b.test/"})");

  EXPECT_FALSE(network_headers_.is_connected());
  EXPECT_THAT(sent_.back(), HasSubstr("net::ERR_FAILED"));
}

// The engine's certificate verifier, which gives each certificate `result` and
// `error`.
class FakeCertVerifier final
    : public cert_verifier::mojom::CertVerifierService {
 public:
  mojo::PendingRemote<cert_verifier::mojom::CertVerifierService> Bind() {
    return receiver_.BindNewPipeAndPassRemote();
  }

  // cert_verifier::mojom::CertVerifierService:
  void EnableNetworkAccess(
      mojo::PendingRemote<network::mojom::URLLoaderFactory>,
      mojo::PendingRemote<cert_verifier::mojom::URLLoaderFactoryConnector>)
      override {}
  void Verify(const net::CertVerifier::RequestParams& params,
              const net::NetLogSource&,
              mojo::PendingRemote<cert_verifier::mojom::CertVerifierRequest>
                  request) override {
    if (goes) {
      return;
    }
    net::CertVerifyResult result;
    result.verified_cert = params.certificate();
    result.is_issued_by_known_root = true;
    result.cert_status = status;
    mojo::Remote<cert_verifier::mojom::CertVerifierRequest>(std::move(request))
        ->Complete(result, error);
  }
  void Verify2QwacBinding(const std::string&,
                          const std::string&,
                          const scoped_refptr<net::X509Certificate>&,
                          const net::NetLogSource&,
                          Verify2QwacBindingCallback callback) override {
    std::move(callback).Run(nullptr);
  }
  void SetConfig(const net::CertVerifier::Config&) override {}

  int error = net::OK;
  net::CertStatus status = 0;
  // Lets go of a certificate without a result.
  bool goes = false;

 private:
  mojo::Receiver<cert_verifier::mojom::CertVerifierService> receiver_{this};
};

// The network's end: what it was told of one certificate, and whether to forget
// what it kept.
class FakeCertNetwork final
    : public cert_verifier::mojom::CertVerifierRequest,
      public cert_verifier::mojom::CertVerifierServiceClient {
 public:
  explicit FakeCertNetwork(
      network::mojom::CertVerifierServiceRemoteParams& params)
      : service_(std::move(params.cert_verifier_service)),
        changes_(this,
                 std::move(params.cert_verifier_service_client_receiver)) {}

  void Verify(const scoped_refptr<net::X509Certificate>& certificate) {
    receiver_.reset();
    service_->Verify(
        net::CertVerifier::RequestParams(certificate, "a.test", /*flags=*/0,
                                         /*ocsp_response=*/"",
                                         /*sct_list=*/""),
        net::NetLogSource(), receiver_.BindNewPipeAndPassRemote());
    receiver_.set_disconnect_handler(
        base::BindLambdaForTesting([this] { dropped = true; }));
  }
  void StopWaiting() { receiver_.reset(); }

  // cert_verifier::mojom::CertVerifierRequest:
  void Complete(const net::CertVerifyResult& given,
                int32_t net_error) override {
    result = given;
    error = net_error;
  }
  // cert_verifier::mojom::CertVerifierServiceClient:
  void OnCertVerifierChanged() override { ++forgets; }

  std::optional<int> error;
  net::CertVerifyResult result;
  bool dropped = false;
  int forgets = 0;

 private:
  mojo::Remote<cert_verifier::mojom::CertVerifierService> service_;
  mojo::Receiver<cert_verifier::mojom::CertVerifierServiceClient> changes_;
  mojo::Receiver<cert_verifier::mojom::CertVerifierRequest> receiver_{this};
};

scoped_refptr<net::X509Certificate> SelfSigned() {
  crypto::keypair::PrivateKey key =
      crypto::keypair::PrivateKey::GenerateEcP256();
  std::string der;
  CHECK(net::x509_util::CreateSelfSignedCert(
      key.key(), net::x509_util::DIGEST_SHA256, "CN=a.test",
      /*serial_number=*/7, base::Time::UnixEpoch(),
      base::Time::UnixEpoch() + base::Days(1),
      /*extension_specs=*/{}, &der));
  return net::X509Certificate::CreateFromBytes(base::as_byte_span(der));
}

// An Electron app's certificates, checked by the app after the engine.
class ElectronCertVerifierTest : public ElectronAppTest {
 public:
  ElectronCertVerifierTest() {
    Hello();
    auto params = network::mojom::CertVerifierServiceRemoteParams::New();
    params->cert_verifier_service = engine_.Bind();
    params->cert_verifier_service_client_receiver =
        engine_changes_.BindNewPipeAndPassReceiver();
    verifier_ =
        ElectronCertVerifier::Front(*params, base::BindLambdaForTesting([this] {
          return app_.has_value() ? app_->SessionIn(kOwn) : nullptr;
        }));
    network_.emplace(*params);
  }
  ~ElectronCertVerifierTest() override {
    // The verifier goes once it hears its network did.
    network_.reset();
    Settle();
  }

  void Check(bool handle) {
    app_->Take(base::StrCat(
        {R"({"type":"certificate_check_handler","session":"","handle":)",
         handle ? "true" : "false", "}"}));
    sent_.clear();
  }
  void Answer(int ask, int result) {
    app_->Take(base::StrCat({R"({"type":"certificate_check_answer","ask":)",
                             base::NumberToString(ask), R"(,"result":)",
                             base::NumberToString(result), "}"}));
    Settle();
  }
  void Verify() {
    network_->Verify(certificate_);
    Settle();
  }
  void Settle() { environment_.RunUntilIdle(); }

  base::test::TaskEnvironment environment_;
  inline static const WebViewPartition kOwn = {.name = "electron-claude",
                                               .persist = true};
  const scoped_refptr<net::X509Certificate> certificate_ = SelfSigned();
  FakeCertVerifier engine_;
  mojo::Remote<cert_verifier::mojom::CertVerifierServiceClient> engine_changes_;
  base::WeakPtr<ElectronCertVerifier> verifier_;
  std::optional<FakeCertNetwork> network_;
};

TEST_F(ElectronCertVerifierTest, TheEnginesResultStandsWithNoCheck) {
  Check(false);
  Verify();
  EXPECT_EQ(network_->error, net::OK);
  EXPECT_TRUE(network_->result.is_issued_by_known_root);
  EXPECT_THAT(sent_, IsEmpty());
}

TEST_F(ElectronCertVerifierTest, TheAppRefusesACertificateTheEngineTrusts) {
  Check(true);
  Verify();
  EXPECT_EQ(network_->error, std::nullopt);
  EXPECT_THAT(sent_,
              ElementsAre(AllOf(HasSubstr(R"("type":"certificate_check")"),
                                HasSubstr(R"("hostname":"a.test")"),
                                HasSubstr(R"("error":"net::OK")"),
                                HasSubstr(R"("error_code":0)"),
                                HasSubstr(R"("known_root":true)"),
                                HasSubstr(R"("subjectName":"a.test")"),
                                HasSubstr("BEGIN CERTIFICATE"))));

  Answer(1, net::ERR_FAILED);
  EXPECT_EQ(network_->error, net::ERR_FAILED);
}

TEST_F(ElectronCertVerifierTest, TheAppAcceptsACertificateTheEngineDoesNot) {
  engine_.error = net::ERR_CERT_AUTHORITY_INVALID;
  engine_.status = net::CERT_STATUS_AUTHORITY_INVALID;
  Check(true);
  Verify();
  Answer(1, net::OK);
  EXPECT_EQ(network_->error, net::OK);
  EXPECT_EQ(network_->result.cert_status, 0u);
  EXPECT_FALSE(network_->result.is_issued_by_known_root);
  EXPECT_TRUE(network_->result.verified_cert);
}

TEST_F(ElectronCertVerifierTest, TheAppLeavesItToTheEngine) {
  engine_.error = net::ERR_CERT_AUTHORITY_INVALID;
  engine_.status = net::CERT_STATUS_AUTHORITY_INVALID;
  Check(true);
  Verify();
  Answer(1, -3);
  EXPECT_EQ(network_->error, net::ERR_CERT_AUTHORITY_INVALID);
  EXPECT_EQ(network_->result.cert_status, net::CERT_STATUS_AUTHORITY_INVALID);
}

TEST_F(ElectronCertVerifierTest, TheAppRefusesWithACertificatesError) {
  Check(true);
  Verify();
  Answer(1, net::ERR_CERT_REVOKED);
  EXPECT_EQ(network_->error, net::ERR_CERT_REVOKED);
  EXPECT_EQ(network_->result.cert_status, net::CERT_STATUS_INVALID);
}

TEST_F(ElectronCertVerifierTest, AnyOtherAnswerIsAPlainRefusal) {
  Check(true);
  int ask = 0;
  for (int answer : {1, std::numeric_limits<int>::max(),
                     static_cast<int>(net::ERR_IO_PENDING),
                     static_cast<int>(net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED),
                     static_cast<int>(net::ERR_ECH_NOT_NEGOTIATED), -209, -215,
                     -216, -218, static_cast<int>(net::ERR_CERT_END), -5000,
                     std::numeric_limits<int>::min()}) {
    SCOPED_TRACE(answer);
    Verify();
    Answer(++ask, answer);
    EXPECT_EQ(network_->error, net::ERR_FAILED);
  }
}

TEST_F(ElectronCertVerifierTest, AnAppThatGoesFirstRefuses) {
  Check(true);
  Verify();
  desk_.calls.clear();
  app_.reset();
  Settle();
  EXPECT_EQ(network_->error, net::ERR_FAILED);
  EXPECT_THAT(desk_.calls,
              ElementsAre("forget certificate results in electron-claude",
                          "end session electron-claude"));
}

TEST_F(ElectronCertVerifierTest, ACheckIsForgottenWithItsConnection) {
  Check(true);
  Verify();
  network_->StopWaiting();
  Settle();
  Answer(1, net::OK);
  EXPECT_EQ(network_->error, std::nullopt);
}

TEST_F(ElectronCertVerifierTest, ACertificateTheEngineLetsGoOfIsLetGoOf) {
  engine_.goes = true;
  Check(true);
  Verify();
  EXPECT_TRUE(network_->dropped);
  EXPECT_THAT(sent_, IsEmpty());
}

TEST_F(ElectronCertVerifierTest, TheNetworkForgetsWhenEitherChanges) {
  engine_changes_->OnCertVerifierChanged();
  Settle();
  EXPECT_EQ(network_->forgets, 1);
  verifier_->ForgetResults();
  Settle();
  EXPECT_EQ(network_->forgets, 2);

  // It goes with its network.
  network_.reset();
  Settle();
  EXPECT_FALSE(verifier_);
}

TEST_F(ElectronCertVerifierTest, OnlyAWaitingCertificateIsAnswered) {
  Check(true);
  Answer(1, net::OK);
  EXPECT_THAT(sent_, ElementsAre(HasSubstr("no certificate is waiting for")));
}

TEST_F(ElectronAppTest, ANewCertificateCheckStartsAfresh) {
  Hello();
  app_->Take(R"({"type":"certificate_check_handler",)"
             R"("session":"persist:cowork","handle":true})");
  EXPECT_THAT(
      desk_.calls,
      ElementsAre("forget certificate results in electron-claude:cowork"));
}

TEST_F(ElectronAppTest, ASessionsProxyIsTheAppsAndStaysWithItsPages) {
  Hello();
  const WebViewPartition own = {.name = "electron-claude", .persist = true};
  app_->Take(R"({"type":"session_call","call":1,"session":"",)"
             R"("method":"set_proxy","mode":"fixed_servers",)"
             R"("proxy_rules":"a.test:8080"})");
  base::WeakPtr<ElectronSession> session = app_->SessionIn(own);
  ASSERT_TRUE(session);
  ASSERT_TRUE(session->HasProxy());
  EXPECT_EQ(session->proxy()->proxy_rules, "a.test:8080");
  EXPECT_THAT(sent_, ElementsAre(HasSubstr(R"("call":1)")));

  app_->Take(R"({"type":"session_call","call":2,"session":"",)"
             R"("method":"set_proxy","mode":"system"})");
  EXPECT_FALSE(session->HasProxy());
  app_->Take(R"({"type":"session_call","call":3,"session":"",)"
             R"("method":"set_proxy","mode":"direct"})");
  EXPECT_TRUE(session->HasProxy());

  // Its pages may outlive it a moment, and never go out without its proxy. The
  // next run's session starts without one.
  EXPECT_THAT(desk_.started, ElementsAre("electron-claude"));
  desk_.calls.clear();
  app_.reset();
  EXPECT_THAT(desk_.calls, ElementsAre("end session electron-claude"));
}

net::ProxyConfig ConfigOf(const ElectronSetProxy& proxy) {
  const std::optional<net::ProxyConfigWithAnnotation> config =
      ElectronProxyConfigOf(proxy);
  EXPECT_TRUE(config.has_value());
  return config.value_or(net::ProxyConfigWithAnnotation()).value();
}

TEST(ElectronProxyConfigTest, EachModeIsReadAsElectronReadsIt) {
  using Mode = electron_wire::ProxyMode;
  EXPECT_FALSE(ElectronProxyConfigOf(std::nullopt).has_value());
  EXPECT_FALSE(ElectronProxyConfigOf(ElectronSetProxy{.mode = Mode::kSystem})
                   .has_value());
  EXPECT_TRUE(ConfigOf({.mode = Mode::kDirect})
                  .Equals(net::ProxyConfig::CreateDirect()));
  EXPECT_TRUE(ConfigOf({.mode = Mode::kAutoDetect}).auto_detect());

  const net::ProxyConfig script = ConfigOf(
      {.mode = Mode::kPacScript, .pac_script = "https://a.test/a.pac"});
  EXPECT_EQ(script.pac_url(), GURL("https://a.test/a.pac"));
  EXPECT_TRUE(script.pac_mandatory());

  const net::ProxyConfig servers = ConfigOf({.mode = Mode::kFixedServers,
                                             .proxy_rules = "socks5://a.test:1",
                                             .bypass_rules = "b.test"});
  EXPECT_EQ(servers.proxy_rules().single_proxies.ToDebugString(),
            "SOCKS5 a.test:1");
  EXPECT_TRUE(
      servers.proxy_rules().bypass_rules.Matches(GURL("https://b.test/")));
  EXPECT_FALSE(
      servers.proxy_rules().bypass_rules.Matches(GURL("https://c.test/")));

  // Neither names a proxy, and Electron then uses none.
  EXPECT_TRUE(ConfigOf({.mode = Mode::kFixedServers})
                  .Equals(net::ProxyConfig::CreateDirect()));
  EXPECT_TRUE(ConfigOf({.mode = Mode::kPacScript})
                  .Equals(net::ProxyConfig::CreateDirect()));
}

// An Electron app session's network, told its proxy.
class ElectronProxyTest : public testing::Test {
 public:
  class Network final : public network::mojom::ProxyConfigClient {
   public:
    explicit Network(network::mojom::NetworkContextParams& params)
        : receiver_(this, std::move(params.proxy_config_client_receiver)) {
      if (params.initial_proxy_config.has_value()) {
        OnProxyConfigUpdated(*params.initial_proxy_config);
      }
    }
    void OnProxyConfigUpdated(
        const net::ProxyConfigWithAnnotation& config) override {
      told.push_back(
          config.value().proxy_rules().single_proxies.ToDebugString());
    }
    void FlushProxyConfig(FlushProxyConfigCallback callback) override {
      std::move(callback).Run();
    }

    // The servers it was told, "" for none, oldest first.
    std::vector<std::string> told;

   private:
    mojo::Receiver<network::mojom::ProxyConfigClient> receiver_;
  };

  static net::ProxyConfigWithAnnotation Server(const std::string& server) {
    return *ElectronProxyConfigOf(
        ElectronSetProxy{.mode = electron_wire::ProxyMode::kFixedServers,
                         .proxy_rules = server});
  }

  void Start(ElectronProxy::Config engine, ElectronProxy::Config app) {
    auto params = network::mojom::NetworkContextParams::New();
    params->initial_proxy_config = std::move(engine);
    params->proxy_config_client_receiver = engine_.BindNewPipeAndPassReceiver();
    proxy_ = ElectronProxy::Front(*params, std::move(app));
    network_.emplace(*params);
  }
  bool Use(ElectronProxy::Config app) {
    bool used = false;
    proxy_->Use(std::move(app),
                base::BindLambdaForTesting([&used] { used = true; }));
    environment_.RunUntilIdle();
    return used;
  }
  void TearDown() override {
    // It goes once it hears its network did.
    network_.reset();
    environment_.RunUntilIdle();
    EXPECT_FALSE(proxy_);
  }

  base::test::TaskEnvironment environment_;
  mojo::Remote<network::mojom::ProxyConfigClient> engine_;
  base::WeakPtr<ElectronProxy> proxy_;
  std::optional<Network> network_;
};

TEST_F(ElectronProxyTest, TheAppsProxyReplacesTheEnginesUntilItGivesItBack) {
  Start(Server("engine.test:1"), std::nullopt);
  EXPECT_TRUE(Use(Server("app.test:1")));
  // Kept for later: the app's still stands.
  engine_->OnProxyConfigUpdated(Server("engine.test:2"));
  environment_.RunUntilIdle();
  EXPECT_TRUE(Use(std::nullopt));
  engine_->OnProxyConfigUpdated(Server("engine.test:3"));
  environment_.RunUntilIdle();
  EXPECT_THAT(network_->told,
              ElementsAre("PROXY engine.test:1", "PROXY app.test:1",
                          "PROXY engine.test:2", "PROXY engine.test:3"));
}

TEST_F(ElectronProxyTest, ANetworkThatStartsAgainKeepsTheAppsProxy) {
  Start(Server("engine.test:1"), Server("app.test:1"));
  EXPECT_THAT(network_->told, ElementsAre("PROXY app.test:1"));
}

TEST_F(ElectronProxyTest, ANetworkWaitsForAnEngineThatHasNotSaidIts) {
  Start(std::nullopt, std::nullopt);
  EXPECT_TRUE(network_->told.empty());
  EXPECT_TRUE(Use(std::nullopt));
  EXPECT_TRUE(network_->told.empty());
  engine_->OnProxyConfigUpdated(Server("engine.test:1"));
  environment_.RunUntilIdle();
  EXPECT_THAT(network_->told, ElementsAre("PROXY engine.test:1"));
}

TEST_F(ElectronProxyTest, AChangeIsDoneWhenItsNetworkGoesFirst) {
  Start(Server("engine.test:1"), std::nullopt);
  bool used = false;
  proxy_->Use(Server("app.test:1"),
              base::BindLambdaForTesting([&used] { used = true; }));
  network_.reset();
  environment_.RunUntilIdle();
  EXPECT_TRUE(used);
}

TEST_F(ElectronAppTest, ASessionsTlsIsWhatTheAppSaidLast) {
  Hello();
  const WebViewPartition work = {.name = "electron-claude:cowork",
                                 .persist = true};
  app_->Take(R"({"type":"set_ssl_config","session":"persist:cowork",)"
             R"("max_version":"tls1_2","disabled_cipher_suites":[49199]})");
  EXPECT_THAT(desk_.calls,
              ElementsAre("change the TLS in electron-claude:cowork"));
  base::WeakPtr<ElectronSession> session = app_->SessionIn(work);
  ASSERT_TRUE(session);
  ASSERT_TRUE(session->HasSslConfig());
  EXPECT_THAT(session->ssl_config()->disabled_cipher_suites,
              ElementsAre(49199));

  app_->Take(R"({"type":"set_ssl_config","session":"persist:cowork",)"
             R"("disabled_cipher_suites":[]})");
  EXPECT_THAT(session->ssl_config()->disabled_cipher_suites, IsEmpty());
  EXPECT_FALSE(session->ssl_config()->max_version.has_value());

  sent_.clear();
  app_->Take(R"({"type":"set_ssl_config","session":"persist:cowork",)"
             R"("disabled_cipher_suites":[65536]})");
  EXPECT_THAT(sent_, ElementsAre(HasSubstr("must be numbers to 65535")));

  sent_.clear();
  app_->Take(R"({"type":"set_ssl_config","session":"persist:cowork",)"
             R"("min_version":"tls1_3","max_version":"tls1_2",)"
             R"("disabled_cipher_suites":[]})");
  EXPECT_THAT(sent_, ElementsAre(HasSubstr("must not be newer than")));
  EXPECT_FALSE(session->ssl_config()->min_version.has_value());
}

// An Electron app session's network, told its TLS.
class ElectronSslConfigTest : public testing::Test {
 public:
  using Version = network::mojom::SSLVersion;

  class Network final : public network::mojom::SSLConfigClient {
   public:
    explicit Network(network::mojom::NetworkContextParams& params)
        : config(std::move(params.initial_ssl_config)),
          receiver_(this, std::move(params.ssl_config_client_receiver)) {}
    void OnSSLConfigUpdated(network::mojom::SSLConfigPtr updated) override {
      config = std::move(updated);
      ++updates;
    }

    // What it was last told.
    network::mojom::SSLConfigPtr config;
    int updates = 0;

   private:
    mojo::Receiver<network::mojom::SSLConfigClient> receiver_;
  };

  // The engine's own, which turns off suite 1 and Encrypted ClientHello.
  static network::mojom::SSLConfigPtr Engine() {
    auto config = network::mojom::SSLConfig::New();
    config->disabled_cipher_suites = {1};
    config->ech_enabled = false;
    return config;
  }

  void Start(network::mojom::SSLConfigPtr engine,
             ElectronSslConfig::Config app) {
    auto params = network::mojom::NetworkContextParams::New();
    params->initial_ssl_config = std::move(engine);
    params->ssl_config_client_receiver = engine_.BindNewPipeAndPassReceiver();
    ssl_config_ = ElectronSslConfig::Front(*params, std::move(app));
    network_.emplace(*params);
  }
  void Use(ElectronSslConfig::Config app) {
    ssl_config_->Use(std::move(app));
    environment_.RunUntilIdle();
  }
  void TearDown() override {
    // It goes once it hears its network did.
    network_.reset();
    environment_.RunUntilIdle();
    EXPECT_FALSE(ssl_config_);
  }

  base::test::TaskEnvironment environment_;
  mojo::Remote<network::mojom::SSLConfigClient> engine_;
  base::WeakPtr<ElectronSslConfig> ssl_config_;
  std::optional<Network> network_;
};

TEST_F(ElectronSslConfigTest, TheAppNarrowsTheEnginesOwn) {
  Start(Engine(), std::nullopt);
  EXPECT_EQ(network_->config, Engine());

  Use(electron_wire::RequestSetSslConfig{
      .disabled_cipher_suites = {0xc02f},
      .max_version = electron_wire::TlsVersion::kTls12});
  EXPECT_EQ(network_->config->version_max, Version::kTLS12);
  EXPECT_EQ(network_->config->version_min, Version::kTLS12);
  EXPECT_THAT(network_->config->disabled_cipher_suites, ElementsAre(1, 0xc02f));
  EXPECT_FALSE(network_->config->ech_enabled);

  // The engine's own changes, and the app's word stands.
  engine_->OnSSLConfigUpdated(network::mojom::SSLConfig::New());
  environment_.RunUntilIdle();
  EXPECT_EQ(network_->config->version_max, Version::kTLS12);
  EXPECT_THAT(network_->config->disabled_cipher_suites, ElementsAre(0xc02f));
  EXPECT_TRUE(network_->config->ech_enabled);

  Use(std::nullopt);
  EXPECT_EQ(network_->config, network::mojom::SSLConfig::New());
}

TEST_F(ElectronSslConfigTest, ANetworkThatStartsAgainKeepsTheAppsTls) {
  const electron_wire::RequestSetSslConfig app = {
      .min_version = electron_wire::TlsVersion::kTls13};
  Start(nullptr, app);
  EXPECT_EQ(network_->config->version_min, Version::kTLS13);
  // Said again, it changes nothing, and connections stay.
  Use(app);
  EXPECT_EQ(network_->updates, 0);
}

}  // namespace

}  // namespace domicile
