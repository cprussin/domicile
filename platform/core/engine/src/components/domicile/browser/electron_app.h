// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_H_

#include <deque>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/functional/callback.h"
#include "base/functional/function_ref.h"
#include "base/memory/raw_ref.h"
#include "base/memory/weak_ptr.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "components/domicile/browser/browser_window_listing.h"
#include "components/domicile/browser/electron_devices.h"
#include "components/domicile/browser/electron_network_calls.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/electron_sign_ins.h"
#include "components/domicile/browser/screen_grant.h"
#include "components/domicile/browser/web_view_partition.h"
#include "components/domicile/mojom/web_view_names.mojom-shared.h"
#include "url/gurl.h"

namespace domicile {

// An ipcMain handler's answer to an invoke: its result, or why it failed.
using ElectronAnswer =
    base::OnceCallback<void(base::expected<base::Value, std::string>)>;

// What a script or a page call gave, undefined as none, or why it failed.
using ElectronPageAnswer = base::OnceCallback<void(
    base::expected<std::optional<base::Value>, std::string>)>;

// What a window's page says to its app through its preload's ipcRenderer.
// A page's new window that its opener keeps a handle on, held unshown while
// the app decides: the desk adopts it as the app's window, and destroying it
// is the app saying no. //chrome makes them over the page's WebContents.
class ElectronHeldPage {
 public:
  virtual ~ElectronHeldPage() = default;
};

struct ElectronPageCalls {
  // ipcRenderer.send. `frame` is the one that sent it, here and in the next
  // three; none for the main frame. `leaving` is the document that did, when
  // another has replaced it.
  base::RepeatingCallback<void(std::string channel,
                               base::ListValue args,
                               std::optional<ElectronFrame> frame,
                               std::optional<ElectronLeavingPage> leaving)>
      sent;
  // ipcRenderer.invoke. `answer` runs once, with a failure when the page goes
  // or its window closes first, or is dropped when the app goes.
  base::RepeatingCallback<void(std::string channel,
                               base::ListValue args,
                               std::optional<ElectronFrame> frame,
                               std::optional<ElectronLeavingPage> leaving,
                               ElectronAnswer answer)>
      invoked;
  // ipcRenderer.sendSync: as invoked, while the page waits.
  base::RepeatingCallback<void(std::string channel,
                               base::ListValue args,
                               std::optional<ElectronFrame> frame,
                               std::optional<ElectronLeavingPage> leaving,
                               ElectronAnswer answer)>
      sent_sync;
  // ipcRenderer.postMessage, with the names of the page's ports that went.
  base::RepeatingCallback<void(std::string channel,
                               base::Value message,
                               std::vector<std::string> ports,
                               std::optional<ElectronFrame> frame,
                               std::optional<ElectronLeavingPage> leaving)>
      posted;
  // A message on one of the page's ports, and the page closing one.
  base::RepeatingCallback<void(std::string port, base::Value data)> port_posted;
  base::RepeatingCallback<void(std::string port)> port_closed;
  // A new document replaced the page, its ports and listeners with it.
  base::RepeatingClosure gone;
  // The shell gave the page a new size, in CSS pixels.
  base::RepeatingCallback<void(int width, int height)> resized;
  // The user clicked entry `command` of the window's menu bar.
  base::RepeatingCallback<void(int command)> menu_clicked;
  // The user asked to close the window, which closes only if the app closes
  // it, as an Electron window's `close` event can prevent it.
  base::RepeatingClosure close_asked;
  // The page asked for a new window, `details`: `held` is it, for one its
  // opener keeps a handle on, or null for one it doesn't (noopener, a middle
  // click), which opens at `details.url` if the app allows it.
  base::RepeatingCallback<void(ElectronWindowOpenDetails details,
                               std::unique_ptr<ElectronHeldPage> held)>
      window_opening;
  // What the page is now: its history, loading, focus and renderer.
  base::RepeatingCallback<void(ElectronPageState state)> state;
  // A find_in_page search is done.
  base::RepeatingCallback<void(ElectronFindResult result)> found;
  // The user asked for a context menu over the page, which the app draws if
  // it wants one, as the engine draws none.
  base::RepeatingCallback<void(ElectronContextMenu menu)> context_menu;
  // The shell made the window `state`; called only when that changes.
  base::RepeatingCallback<void(ElectronWindowState state)> window_state;
  // An event of one of the page's DevTools clients, which page calls drive.
  base::RepeatingCallback<void(ElectronDevToolsMessage event)> devtools_event;
  // webContents.debugger's client detached from the page, for `reason`.
  base::RepeatingCallback<void(std::string reason)> debugger_detached;
  // What the page's frames did, which the app hears of as Electron's
  // navigation events: a navigation starting, redirected and committing, a
  // frame failing to load, a frame but the main frame finishing loading, and
  // a frame made.
  base::RepeatingCallback<void(ElectronNavigation navigation)>
      navigation_started;
  base::RepeatingCallback<void(ElectronNavigation navigation)>
      navigation_redirected;
  base::RepeatingCallback<void(ElectronNavigationCommit commit)>
      navigation_committed;
  base::RepeatingCallback<void(ElectronLoadFailure failure)> load_failed;
  base::RepeatingCallback<void(ElectronFrame frame)> frame_loaded;
  base::RepeatingCallback<void(ElectronFrame frame, bool main_frame)>
      frame_created;
  // The page navigates a frame itself, or a server redirects a navigation
  // (`redirect`): the app decides, and `answered` runs once with whether it
  // goes on.
  base::RepeatingCallback<void(ElectronNavigation navigation,
                               bool redirect,
                               base::OnceCallback<void(bool proceed)> answered)>
      will_navigate;
  // The page's `beforeunload` asked to stay: the app decides, and `answered`
  // runs once with whether the page leaves anyway.
  base::RepeatingCallback<void(base::OnceCallback<void(bool unload)> answered)>
      will_prevent_unload;
  // What else the app's webContents hears of its page: its console, its
  // sound, its input, and the rest of electron_page_reports.h.
  base::RepeatingCallback<void(ElectronPageReport report)> reported;
  // The user pressed the mouse's back or forward button in the page.
  base::RepeatingCallback<void(ElectronAppCommand command)> app_command;
  // The desk's id of the app's window `window`, which the page's desktop
  // getUserMedia() captures when it names it as win.getMediaSourceId does;
  // nothing when `window` names none of the app's windows, or a view.
  base::RepeatingCallback<std::optional<std::string>(int window)> window_source;
  // The desk's id of the app's window `window`, which the page may show in an
  // element of its own: nothing unless the app opened it for this page's
  // <webview>.
  base::RepeatingCallback<std::optional<std::string>(int window)>
      webview_window;
};

// A window's menu bar, as the desk lists it: the menu's entries as JSON
// (empty for none), whether the bar shows, and whether it hides until Alt.
struct ElectronDeskMenuBar {
  std::string menu;
  bool visible = true;
  bool auto_hide = false;

  friend bool operator==(const ElectronDeskMenuBar&,
                         const ElectronDeskMenuBar&) = default;
};

// A message box over a window, as the desk lists it: the box as JSON (see
// ElectronShowMessageBox), how many buttons it has, and the button that
// answers when the shell can't, as when the window closes first.
struct ElectronDeskMessageBox {
  // The app's number for it, which CloseMessageBox names.
  int box = 0;
  std::string message_box;
  int buttons = 0;
  int cancel_id = 0;
};

// A popup menu over a window, as the desk lists it: the menu's entries as
// JSON (see MenuEntry in electron.schema.json), and where the app asked for
// it, in CSS pixels from the page's top left. Without `x` and `y` it goes
// where the user last pressed in the page.
struct ElectronDeskPopupMenu {
  std::string menu;
  std::optional<int> x;
  std::optional<int> y;
};

// Where a window holds one of its views, as the desk lists it: the view's
// desk id and the app's bounds, in CSS pixels from the window page's top left.
struct ElectronDeskView {
  std::string id;
  int x = 0;
  int y = 0;
  int width = 0;
  int height = 0;
  bool hidden = false;

  friend bool operator==(const ElectronDeskView&,
                         const ElectronDeskView&) = default;
};

// Where a page's protocol request is answered: the loader that made it. The
// app calls Respond or Fail once; after a streamed Respond, Data until End.
// Destroying a responder that has not finished fails its request, as when
// the app goes.
class ElectronResponder {
 public:
  virtual ~ElectronResponder() = default;

  virtual void Respond(ElectronResponse response) = 0;
  // Why the app's handler failed, instead of a response.
  virtual void Fail(const std::string& why) = 0;
  // A piece of a streamed body.
  virtual void Data(std::string bytes) = 0;
  // A streamed body is complete, or broke off for `error`.
  virtual void End(const std::optional<std::string>& error) = 0;
};

class ElectronApp;

// What the app does to one of its pages' downloads, which
// electron_downloads.h implements over the DownloadItem.
class ElectronDownloadControl {
 public:
  virtual ~ElectronDownloadControl() = default;

  virtual void Pause() = 0;
  virtual void Resume() = 0;
  virtual void Cancel() = 0;
};

// Where a waiting request hears the app's answer to one of its webRequest
// events.
using ElectronWebRequestAnswered =
    base::OnceCallback<void(ElectronWebRequestAnswer)>;

// One of an app's sessions, as its pages' loaders see it: which schemes the
// app handles there, and the way to its handlers. Lives as long as its app.
class ElectronSession {
 public:
  ElectronSession(ElectronApp& app, std::string name);
  ElectronSession(const ElectronSession&) = delete;
  ElectronSession& operator=(const ElectronSession&) = delete;
  ~ElectronSession();

  // Whether the app handles `scheme`'s requests in this session.
  bool Handles(std::string_view scheme) const;
  // The schemes it handles that the network does not: file: and the app's
  // own, which a document needs a loader for before it asks. file: only for a
  // document that `reads_files`.
  std::vector<std::string> LocalSchemes(bool reads_files) const;
  // Asks the app's handler for `fetch`, a request in a scheme it handles.
  // Returns the request's number.
  int Fetch(ElectronFetch fetch, std::unique_ptr<ElectronResponder> responder);
  // The page took `bytes` of request `request`'s streamed answer, so the app
  // may send as much again.
  void FetchTaken(int request, int bytes);
  // The page wants no more of request `request`'s answer. The app may have
  // sent more already, so the request stays until the app ends it.
  void CancelFetch(int request);

  // Whether the app has a webRequest listener for `event` in this session.
  bool ListensFor(ElectronWebRequestEvent event) const;
  // Whether it has any.
  bool ListensForWebRequests() const { return !web_request_events_.empty(); }
  // Asks the app's listener for `event`, one a request waits on, about a
  // request desk window `window`'s page made (nothing when no window's page
  // made it). `answered` runs once, with the answer or, when the app goes
  // first, with a cancel.
  void AskWebRequest(ElectronWebRequestEvent event,
                     const std::optional<std::string>& window,
                     ElectronWebRequestDetails details,
                     ElectronWebRequestAnswered answered);
  // Tells the app's listener of `event`, one nothing waits on.
  void TellWebRequest(ElectronWebRequestEvent event,
                      const std::optional<std::string>& window,
                      ElectronWebRequestDetails details);

  // Whether the app has a permission request handler in this session. Without
  // one, what its pages ask for is granted, as in Electron.
  bool HandlesPermissions() const { return handles_permissions_; }
  // Asks the app's handler about `details`, a request desk window `window`'s
  // page made. `answered` runs once, with the handler's answer or, when the
  // app goes first, with a denial. It is dropped when the window closes first,
  // as are the sign-in and certificate questions below.
  void AskPermission(const std::string& window,
                     ElectronPermissionDetails details,
                     base::OnceCallback<void(bool granted)> answered);

  // Whether the app has a permission check handler in this session. Without
  // one, its pages' checks are granted.
  bool HandlesPermissionChecks() const { return handles_permission_checks_; }
  // What the app's check handler said of `name`, a permission by Electron's
  // name, for a frame of `requesting_origin` in desk window `window`'s page
  // (none for a worker's) of `embedding_origin`, both serialized: nothing when
  // it has not answered for those origins yet. Electron asks its handler on
  // every check, which the engine can't wait for, so this also asks the app
  // again, once at a time for those origins, and a later check reads its newer
  // answer.
  std::optional<bool> CheckPermission(const std::optional<std::string>& window,
                                      std::string_view name,
                                      const std::string& requesting_origin,
                                      const std::string& embedding_origin);

  // Asks the app's will-download where `details`, a download desk window
  // `window`'s page started, goes, and gives the app `control` of it.
  // `decided` runs once, with the app's answer or, when the app goes first,
  // with a cancel. Returns the number the app knows the download by.
  int AskDownload(const std::string& window,
                  const ElectronDownloadDetails& details,
                  base::WeakPtr<ElectronDownloadControl> control,
                  base::OnceCallback<void(ElectronDownloadAnswer)> decided);
  // Tells the app how download `download` goes: from its answer until the
  // download is done.
  void DownloadUpdated(int download, const ElectronDownloadProgress& progress);
  // Asks the app's `login` listeners about a sign-in a request in this
  // session needs, made by desk window `window`'s page (nothing when none
  // made it). `answered` runs once, with a cancel when the app goes first.
  void AskToSignIn(const std::optional<std::string>& window,
                   const ElectronLoginAsk& login,
                   ElectronSignInAsks::LoginAnswered answered);
  // Asks its `certificate-error` listeners whether to trust a certificate the
  // engine could not verify; a refusal when the app goes first.
  void AskAboutCertificateError(
      const std::string& window,
      const ElectronCertificateErrorAsk& error,
      ElectronSignInAsks::CertificateAnswered answered);
  // Asks its `select-client-certificate` listeners which of the offered
  // certificates to sign in with; none when the app goes first.
  void AskForClientCertificate(
      const std::optional<std::string>& window,
      const ElectronClientCertificateAsk& select,
      ElectronSignInAsks::ClientCertificateAnswered answered);

  // Whether the app checks this session's certificates itself, as
  // setCertificateVerifyProc.
  bool ChecksCertificates() const { return checks_certificates_; }
  // Asks it about `check`, whose ask and session this fills in. `answered`
  // runs once, with a certificate_check_answer's result or, when the app goes
  // first, with a failure.
  void AskToCheckCertificate(electron_wire::EventCertificateCheck check,
                             base::OnceCallback<void(int result)> answered);

  // The proxy the app gave this session's requests, as setProxy; none while
  // they use the engine's own.
  const std::optional<ElectronSetProxy>& proxy() const { return proxy_; }
  bool HasProxy() const { return proxy_.has_value(); }

  // The TLS the app left this session's connections, as setSSLConfig; none
  // while they use the engine's own.
  const std::optional<electron_wire::RequestSetSslConfig>& ssl_config() const {
    return ssl_config_;
  }
  bool HasSslConfig() const { return ssl_config_.has_value(); }

  // Whether the app says what its pages' getDisplayMedia() share, as
  // setDisplayMediaRequestHandler.
  bool HandlesDisplayMedia() const { return handles_display_media_; }
  // Asks it about `request`, made by desk window `window`'s page, whose ask,
  // session and window this fills in. `answered` runs once, with what the app
  // lets the page have, or nothing when it refuses or goes first. It is
  // dropped when the window closes first.
  void AskDisplayMedia(
      const std::string& window,
      electron_wire::EventDisplayMediaRequest request,
      base::OnceCallback<void(std::optional<ScreenGrant>)> answered);

  // Asks the app which device `request`, desk window `window`'s page's, gets;
  // this fills in its ask, session and window. `answered` runs once, with the
  // id of the one it gives, or none, also when the app goes first. It is
  // dropped when the window closes first.
  void AskDevice(const std::string& window,
                 electron_wire::EventDeviceRequest request,
                 base::OnceCallback<void(std::optional<std::string>)> answered);
  // Tells it of a device that came or went meanwhile.
  void TellDevice(const std::string& window,
                  electron_wire::EventDeviceChanged change);
  // Tells it of a device that desk window `window`'s page gave up.
  void TellDeviceRevoked(const std::string& window,
                         electron_wire::EventDeviceRevoked revoked);
  // Asks its device permission handler whether `origin` may use `device`, the
  // one `devices` is. device_picks() has the answer once `answered` runs, also
  // when the app goes first.
  void AskDevicePermission(const url::Origin& origin,
                           const ElectronDeviceKey& device,
                           electron_wire::Devices devices,
                           base::OnceClosure answered);
  // Runs `next` once all it was asked so far is answered: what needs no asking
  // keeps its place among what does.
  void AfterDevicePermissions(base::OnceClosure next);
  // The devices this session's pages may use.
  ElectronDevicePicks& device_picks() { return device_picks_; }
  // The USB interface classes its pages may not claim, as the app's handler
  // said; none for WebUSB's own.
  const std::optional<std::vector<uint8_t>>& usb_protected_classes() const {
    return usb_protected_classes_;
  }

  // Tells the app's `preconnect` listeners that a page's resource hint
  // opened a connection to `url`.
  void TellPreconnect(const GURL& url, bool allow_credentials);

  // The user agent of the session's pages: session.setUserAgent's, else the
  // app's fallback; empty for the engine's.
  const std::string& user_agent() const;
  const std::string& name() const { return name_; }
  // What the app said of itself, which its pages are told. A session is made
  // only after the hello.
  const ElectronHello& hello() const;
  base::WeakPtr<ElectronSession> GetWeakPtr() {
    return weak_factory_.GetWeakPtr();
  }

 private:
  friend class ElectronApp;

  const raw_ref<ElectronApp> app_;
  const std::string name_;
  std::set<std::string> schemes_;
  std::set<ElectronWebRequestEvent> web_request_events_;
  bool handles_permissions_ = false;
  bool handles_permission_checks_ = false;
  bool checks_certificates_ = false;
  std::optional<ElectronSetProxy> proxy_;
  std::optional<electron_wire::RequestSetSslConfig> ssl_config_;
  bool handles_display_media_ = false;
  ElectronDevicePicks device_picks_;
  std::optional<std::vector<uint8_t>> usb_protected_classes_;
  // The check handler's answers, by (requesting, embedding) origin: the
  // permissions it granted.
  using CheckOrigins = std::pair<std::string, std::string>;
  std::map<CheckOrigins, std::set<std::string>> check_answers_;
  // The origins the app is being asked about.
  std::set<CheckOrigins> checks_asked_;
  std::string user_agent_;
  base::WeakPtrFactory<ElectronSession> weak_factory_{this};
};

// A watch on a session's cookies, which ElectronDesk::WatchCookies starts.
// Destroying it ends the watch.
class ElectronCookieWatch {
 public:
  virtual ~ElectronCookieWatch() = default;
};

// What an Electron app opens a window with, for its page and for itself.
struct ElectronWindowPage {
  std::string app_id;
  // Runs before each of its pages' own scripts. None when empty.
  std::string preload;
  // Whether `preload` runs in a world of its own, not its page's.
  bool context_isolation = true;
  // What its renderer is told, as Electron's additionalArguments.
  std::vector<std::string> arguments;
  // Its pages have Node.js, in a renderer of their own that isn't sandboxed.
  std::optional<ElectronNode> node;
  // What its pages tell the app.
  ElectronPageCalls calls;
  // What its pages load through.
  base::WeakPtr<ElectronSession> session;
  // The window shows it instead of its page's, when it isn't empty.
  std::string title;
  // Listed for the shell to leave out of sight.
  bool hidden = false;
  // It loads as this, or as its session's when empty.
  std::string user_agent;
  // Without it, its pages read other origins' answers.
  bool web_security = true;
  // Without it, its pages' own scripts don't run.
  bool javascript = true;
  ElectronBlinkFeatures blink_features;
  // Whether `preload` runs in its pages' frames too.
  bool preload_in_frames = false;
};

// What an Electron app's windows are on the desk: app windows, named by the
// desk's own window ids. //chrome implements it over its browser windows.
class ElectronDesk {
 public:
  virtual ~ElectronDesk() = default;

  // Registers an app's own `schemes` in every process that will read its URLs,
  // then runs `done`.
  virtual void RegisterSchemes(std::vector<ElectronScheme> schemes,
                               base::OnceClosure done) = 0;
  // Opens an app window at `url`, loaded with `load`, that shows `page`, in
  // `partition`. A `view` is a WebContentsView's page, listed only while a
  // window holds it. With a `history`, the page opens with it, at its entry
  // `url`, instead of loading `url`. Returns its id, or nothing when there is
  // no shell to open it in.
  virtual std::optional<std::string> Open(
      const GURL& url,
      const ElectronLoadOptions& load,
      const std::optional<ElectronHistory>& history,
      const WebViewPartition& partition,
      bool view,
      ElectronWindowPage page) = 0;
  // Makes `held`, a page's new window the app allowed, a window that shows
  // `page`. It stays in its opener's partition and session. Returns its id, or
  // nothing when there is no shell to show it in.
  virtual std::optional<std::string> Adopt(
      std::unique_ptr<ElectronHeldPage> held,
      ElectronWindowPage page) = 0;
  // Window `id` holds `views`, bottom first, and no others. A view another
  // window held moves here.
  virtual void SetViews(const std::string& id,
                        std::vector<ElectronDeskView> views) = 0;
  // Window `id`'s menu bar, which the shell draws under its tab.
  virtual void SetMenuBar(const std::string& id, ElectronDeskMenuBar bar) = 0;
  // Asks `box` over window `id`, after any the window is already asking, and
  // runs `answered` with the button the user pressed and whether the checkbox
  // was left checked. A window that closes first answers its boxes with their
  // cancel buttons.
  virtual void ShowMessageBox(
      const std::string& id,
      ElectronDeskMessageBox box,
      base::OnceCallback<void(int response, bool checkbox_checked)>
          answered) = 0;
  // Takes the app's box `box` off window `id`, answering it with its cancel
  // button, if it still waits there.
  virtual void CloseMessageBox(const std::string& id, int box) = 0;
  // Shows `menu` over window `id`, in place of any it shows, which closes
  // with nothing chosen, and runs `closed` with the entry the user chose, or
  // 0 once it is put away: by the user, by ClosePopupMenu or by the window
  // closing.
  virtual void ShowPopupMenu(const std::string& id,
                             ElectronDeskPopupMenu menu,
                             base::OnceCallback<void(int command)> closed) = 0;
  // Puts away the popup menu window `id` shows, if it shows one.
  virtual void ClosePopupMenu(const std::string& id) = 0;
  virtual void Load(const std::string& id,
                    const GURL& url,
                    const ElectronLoadOptions& load) = 0;
  virtual void Focus(const std::string& id) = 0;
  // Shows entry `index` of window `id`'s page's history, if it has one.
  virtual void GoToIndex(const std::string& id, int index) = 0;
  // Forgets every entry of window `id`'s page's history but the one shown.
  virtual void ClearHistory(const std::string& id) = 0;
  // Forgets entry `index` of window `id`'s page's history, if it has one
  // and doesn't show it.
  virtual void RemoveHistoryEntry(const std::string& id, int index) = 0;
  // Does `command` at the focus in window `id`'s page.
  virtual void Edit(const std::string& id, ElectronEditCommand command) = 0;
  // Puts `text` in place of the word at the selection in window `id`'s page:
  // as a spelling correction, if `misspelling`.
  virtual void Replace(const std::string& id,
                       const std::string& text,
                       bool misspelling) = 0;
  // Searches window `id`'s page, which answers with its page calls' `found`.
  virtual void FindInPage(const std::string& id,
                          const ElectronFindInPage& find) = 0;
  // Ends window `id`'s page's search, doing `action` with its match.
  virtual void StopFindInPage(const std::string& id,
                              ElectronStopFindAction action) = 0;
  // Downloads `url` as window `id`'s page would, sending `headers` too.
  virtual void DownloadUrl(const std::string& id,
                           const GURL& url,
                           const ElectronHeaders& headers) = 0;
  // The title the desktop shows for window `id`, over its page's.
  virtual void SetTitle(const std::string& id, const std::string& title) = 0;
  // Whether the desktop shows window `id`. A hidden window stays open, its
  // page running.
  virtual void SetHidden(const std::string& id, bool hidden) = 0;
  // The state the app asks for window `id`, listed for the shell, which
  // decides and says what it did through the page's window_state call.
  virtual void SetWindowState(const std::string& id,
                              ElectronWindowState state) = 0;
  // Whether window `id` asks for the user's attention, listed for the shell
  // until the window has the keyboard.
  virtual void SetUrgent(const std::string& id, bool urgent) = 0;
  // Whether the pointer goes through window `id` to what is under it, listed
  // for the shell.
  virtual void SetIgnoresPointer(const std::string& id, bool ignores) = 0;
  // Where window `id` draws and takes input, listed for the shell: within
  // `rects`, in CSS pixels from its page's top left.
  virtual void SetShape(const std::string& id,
                        const std::vector<ElectronShapeRect>& rects) = 0;
  // Closes window `id` once its page agrees.
  virtual void AskToClose(const std::string& id) = 0;
  // Closes window `id` without asking.
  virtual void Close(const std::string& id) = 0;
  // webContents.send: `args_json`, a JSON array, on `channel` to window
  // `id`'s page, for its preload's ipcRenderer.
  virtual void SendToPage(const std::string& id,
                          const std::string& channel,
                          const std::string& args_json,
                          const std::optional<ElectronFrame>& frame) = 0;
  // webContents.executeJavaScript: runs `code` in the main world of window
  // `id`'s page, as if the user had acted when `user_gesture`, and runs
  // `done` once with what it gave, after a promise it gives settles, or why
  // it gave nothing, which a page that goes first is.
  virtual void ExecuteJavaScript(const std::string& id,
                                 const std::string& code,
                                 bool user_gesture,
                                 ElectronPageAnswer done) = 0;
  // webContents.postMessage: `message_json` on `channel`, and a port in the
  // page for each of `ports`.
  virtual void PostToPage(const std::string& id,
                          const std::string& channel,
                          const std::string& message_json,
                          const std::vector<std::string>& ports) = 0;
  // `data_json` on port `port`, to its end in window `id`'s page.
  virtual void PostToPort(const std::string& id,
                          const std::string& port,
                          const std::string& data_json) = 0;
  // Closes port `port`'s end in window `id`'s page.
  virtual void ClosePort(const std::string& id, const std::string& port) = 0;
  // Window `id`'s page loads as `user_agent` from its next navigation on.
  virtual void SetUserAgent(const std::string& id,
                            const std::string& user_agent) = 0;
  // Carries `method` out on window `id`'s page, and runs `done` once with
  // what it gave, or why it gave nothing, which a page that goes first is.
  // See electron_page_call.h.
  virtual void CallPage(const std::string& id,
                        ElectronPageMethod method,
                        ElectronPageAnswer done) = 0;
  // Does `action` to window `id`'s page; see electron_page_reports.h. Returns
  // why the page refuses it, as for an answer to a question it never asked.
  // ElectronApp does set_page_user_agent itself, with SetUserAgent.
  virtual std::optional<std::string> AskPage(const std::string& id,
                                             ElectronPageAction action) = 0;

  // An app session's storage, in `partition`. Each runs `done` once, which
  // may be after the app has gone.
  //
  // The cookies a request to `url` would send, or every cookie without one.
  virtual void GetCookies(
      const WebViewPartition& partition,
      const std::optional<GURL>& url,
      base::OnceCallback<void(std::vector<ElectronCookie>)> done) = 0;
  // Sets a cookie, or says why it could not.
  virtual void SetCookie(
      const WebViewPartition& partition,
      const ElectronCookieDetails& details,
      base::OnceCallback<void(std::optional<std::string> why)> done) = 0;
  // Removes cookie `name` that a request to `url` would send.
  virtual void RemoveCookie(const WebViewPartition& partition,
                            const GURL& url,
                            const std::string& name,
                            base::OnceClosure done) = 0;
  // Writes the cookies to disk.
  virtual void FlushCookies(const WebViewPartition& partition,
                            base::OnceClosure done) = 0;
  // Calls `changed` with each change to the cookies until the watch is
  // destroyed.
  virtual std::unique_ptr<ElectronCookieWatch> WatchCookies(
      const WebViewPartition& partition,
      base::RepeatingCallback<void(const ElectronCookieChange& change)>
          changed) = 0;
  virtual void ClearStorage(const WebViewPartition& partition,
                            const ElectronClearStorage& clear,
                            base::OnceClosure done) = 0;
  // The HTTP cache.
  virtual void ClearCache(const WebViewPartition& partition,
                          base::OnceClosure done) = 0;
  // Ends the session as its app goes: one in memory keeps nothing, and one on
  // disk loses its session cookies. Another run of the app there keeps both,
  // and has its own proxy and TLS from then on.
  virtual void EndSession(const WebViewPartition& partition) = 0;
  // A call on the session's network or the rest of its storage
  // (electron_network_calls.h): its result, or why it failed.
  virtual void RunNetworkCall(
      const WebViewPartition& partition,
      const ElectronNetworkCall& call,
      base::OnceCallback<void(base::expected<base::Value, std::string>)>
          done) = 0;
  // Calls `changed` with each change to the session's service workers until
  // the watch is destroyed.
  virtual std::unique_ptr<ElectronServiceWorkerWatch> WatchServiceWorkers(
      const WebViewPartition& partition,
      base::RepeatingCallback<void(const ElectronServiceWorkerChange& change)>
          changed) = 0;
  // The app checks the partition's certificates itself from now on, or anew,
  // or no more: a check's answer from before counts for nothing.
  virtual void CertificateChecksChanged(const WebViewPartition& partition) = 0;
  // The app has its first word in the partition's session. Its storage may
  // still use the proxy and TLS of the app's last run, which its pages and
  // workers keep until they go: from now on it has neither until the app gives
  // it one.
  virtual void SessionStarted(const WebViewPartition& partition) = 0;
  // The app gave the partition a proxy, or another, or gives it none any more.
  // `done` runs once its network uses what it has now.
  virtual void ProxyChanged(const WebViewPartition& partition,
                            base::OnceClosure done) = 0;
  // The app said which TLS the partition's connections may use, or another.
  virtual void SslConfigChanged(const WebViewPartition& partition) = 0;
};

// One connection to the Electron socket: one running app. Turns its request
// lines into calls on the desk, and what happens to its windows into event
// lines. See electron_protocol.h. UI thread only.
class ElectronApp {
 public:
  using Send = base::RepeatingCallback<void(std::string line)>;

  // `engine` is what hello's answer names.
  ElectronApp(ElectronDesk& desk, Send send, ElectronEngineInfo engine);
  ElectronApp(const ElectronApp&) = delete;
  ElectronApp& operator=(const ElectronApp&) = delete;
  // Closes the app's windows: an app whose main process is gone cannot run
  // them.
  ~ElectronApp();

  // Answers one request line, or holds it until the schemes the app
  // registered before it are.
  void Take(std::string_view line);

  // Reports the app's windows that closed or changed title, from the desk's
  // whole list of browser windows.
  void Listed(const std::vector<ListedBrowserWindow>& listing);

  // Reports that window `id`'s page finished loading. Any other id is not
  // this app's.
  void Loaded(const std::string& id);
  // Reports that window `id`'s main frame's DOM is ready. Any other id is not
  // this app's.
  void DomReady(const std::string& id);

  // Reports that the engine loaded its dictionary for `language`, now or once
  // the app has said hello. Each language is reported once.
  void SpellcheckDictionaryInitialized(const std::string& language);
  // Reports that the engine learned more of its GPU, once the app has said
  // hello.
  void GpuInfoUpdated();

  // The app's session whose storage is `partition`: what its workers with no
  // page of their own, shared and service ones, load through. Nothing when
  // the app has none there.
  base::WeakPtr<ElectronSession> SessionIn(
      const WebViewPartition& partition) const;

 private:
  friend class ElectronSession;

  struct Window {
    std::string id;
    std::string title;
    // Its session, by its Electron partition.
    std::string session;
    // A WebContentsView's page rather than a BrowserWindow.
    bool view = false;
    // Its webContents has a listener its navigations wait on.
    bool listens_for_navigation = false;
    // Its page has the keyboard, as the last page_state said.
    bool focused = false;

    // webContents.setUserAgent's, over its session's; empty for none.
    std::string user_agent;
    // For a <webview>'s page, the window whose page has the element.
    std::optional<ElectronWindow> embedder;
  };

  // A page's protocol request, waiting on the app's handler.
  struct Pending {
    std::unique_ptr<ElectronResponder> responder;
    // Responded with a body that follows in pieces.
    bool streaming = false;
  };

  // A request waiting on the app's answer to one of its webRequest events.
  struct Ask {
    ElectronWebRequestEvent event;
    ElectronWebRequestAnswered answered;
  };

  // Tells the app window `number`'s page is titled `title`, unless it knows.
  void ReportTitle(ElectronWindow number, const std::string& title);

  // Session `name`, made the first time the app names it.
  ElectronSession& SessionNamed(const std::string& name);
  // Answers one request line, held no longer.
  void AnswerLine(std::string_view line);
  void SchemesRegistered();
  void HandleProtocol(const ElectronHandleProtocol& handle);
  void ListenForWebRequests(ElectronWebRequestListen listen);
  void SendWebRequest(const std::string& session,
                      ElectronWebRequestEvent event,
                      std::optional<int> ask,
                      const std::optional<std::string>& window,
                      const ElectronWebRequestDetails& details);
  void StartAsk(const std::string& session,
                ElectronWebRequestEvent event,
                const std::optional<std::string>& window,
                const ElectronWebRequestDetails& details,
                ElectronWebRequestAnswered answered);
  void Answer(ElectronWebRequestAnswer answer);
  void HandlePermissions(const ElectronPermissionHandler& handler);
  void StartPermissionAsk(const std::string& session,
                          const std::string& window,
                          const ElectronPermissionDetails& details,
                          base::OnceCallback<void(bool granted)> answered);
  void AnswerPermission(const ElectronPermissionAnswer& answer);
  void HandlePermissionChecks(const ElectronPermissionCheckHandler& handler);
  void AnswerPermissionChecks(ElectronPermissionCheckAnswers answers);
  void HandleCertificateChecks(
      const electron_wire::RequestCertificateCheckHandler& handler);
  void AnswerCertificateCheck(
      const electron_wire::RequestCertificateCheckAnswer& answer);
  void SetSslConfig(electron_wire::RequestSetSslConfig config);
  void HandleDisplayMedia(
      const electron_wire::RequestDisplayMediaHandler& handler);
  void AnswerDisplayMedia(
      const electron_wire::RequestDisplayMediaAnswer& answer);
  void AnswerDevice(electron_wire::RequestDeviceAnswer answer);
  void HandleDevicePermissions(
      const electron_wire::RequestDevicePermissionHandler& handler);
  void AnswerDevicePermission(
      const electron_wire::RequestDevicePermissionAnswer& answer);
  void ProtectUsbClasses(
      const electron_wire::RequestUsbProtectedClasses& protect);
  int StartDownloadAsk(
      const std::string& session,
      const std::string& window,
      const ElectronDownloadDetails& details,
      base::WeakPtr<ElectronDownloadControl> control,
      base::OnceCallback<void(ElectronDownloadAnswer)> decided);
  void AnswerDownload(ElectronDownloadAnswer answer);
  void DownloadUpdated(int number, const ElectronDownloadProgress& progress);
  void ControlDownload(const ElectronDownloadControlCall& call);
  // The app's number for desk window `id`, if it is one of the app's.
  std::optional<ElectronWindow> NumberOf(const std::string& id) const;
  // A call on one of the app's sessions, answered with a session_result.
  void RunSessionCall(ElectronSessionCall call);
  void SessionCallDone(int call,
                       base::expected<base::Value, std::string> result);
  // A change to the cookies of session `session`, which the app watches.
  void CookieChanged(const std::string& session,
                     const ElectronCookieChange& change);
  int StartFetch(const std::string& session,
                 ElectronFetch fetch,
                 std::unique_ptr<ElectronResponder> responder);
  // See ElectronSession. Neither tells the app of a request it has ended.
  void FetchTaken(int request, int bytes);
  void CancelFetch(int request);
  void Respond(ElectronProtocolResponse response);
  void ReceiveData(ElectronProtocolData data);
  void EndBody(const ElectronProtocolEnd& end);
  // Fails protocol request `request` for the app's bad line, `why`.
  void FailRequest(int request, const std::string& why);
  // Whether `url` opens in session `session`'s windows, or else refuses
  // window `number`'s request.
  bool Opens(ElectronWindow number,
             const std::string& session,
             const GURL& url);
  // The same of the base address `load` gives a data: page, if any.
  bool OpensOver(ElectronWindow number,
                 const std::string& session,
                 const ElectronLoadOptions& load);

  void Open(const ElectronOpenWindow& open);
  // Asks the desk for window `id`, unless the app asked believing it had the
  // keyboard (`focused`) and none of its pages has it now. Such a request was
  // made before the app heard the user had moved on, as an app focusing its
  // page just after the user picked another tab in its group: granting it would
  // take the keyboard back from the user's choice. xdg-activation drops a
  // native window's request from before the keyboard last moved the same way.
  void FocusWindow(const std::string& id, bool focused);
  // What the window `open` asks for opens with.
  ElectronWindowPage PageFor(const ElectronOpenWindow& open);
  // What window `number`'s page calls the app with.
  ElectronPageCalls CallsFor(ElectronWindow number);
  // Window `number`'s page asked for a window: the app's handler decides.
  void PageWindowOpening(ElectronWindow number,
                         ElectronWindowOpenDetails details,
                         std::unique_ptr<ElectronHeldPage> held);
  void AnswerWindowOpen(ElectronWindowOpenAnswer answer);
  void Reply(ElectronReply reply);
  // Fails window `number`'s page's invokes the app has not answered, for `why`.
  void FailInvokes(ElectronWindow number, const std::string& why);
  void PageSent(ElectronWindow number,
                std::string channel,
                base::ListValue args,
                std::optional<ElectronFrame> frame,
                std::optional<ElectronLeavingPage> leaving);
  // ipcRenderer.invoke and sendSync, which differ only in their event.
  void PageInvoked(ElectronWindow number,
                   bool sync,
                   std::string channel,
                   base::ListValue args,
                   std::optional<ElectronFrame> frame,
                   std::optional<ElectronLeavingPage> leaving,
                   ElectronAnswer answer);
  void PagePosted(ElectronWindow number,
                  std::string channel,
                  base::Value message,
                  std::vector<std::string> ports,
                  std::optional<ElectronFrame> frame,
                  std::optional<ElectronLeavingPage> leaving);
  void PagePortPosted(ElectronWindow number,
                      std::string port,
                      base::Value data);
  void PagePortClosed(ElectronWindow number, std::string port);
  void PageGone(ElectronWindow number);
  void PageResized(ElectronWindow number, int width, int height);
  void SetViews(const ElectronSetViews& set);
  void MenuClicked(ElectronWindow number, int command);
  void AppCommanded(ElectronWindow number, ElectronAppCommand command);
  void CloseAsked(ElectronWindow number);
  void PageStateChanged(ElectronWindow number, ElectronPageState state);
  void WindowStateChanged(ElectronWindow number, ElectronWindowState state);
  void PageFound(ElectronWindow number, ElectronFindResult result);
  // Sends `line`, of what window `number`'s page did, while it is open.
  void TellOfPage(ElectronWindow number, const std::string& line);
  void PageNavigationStarted(ElectronWindow number,
                             ElectronNavigation navigation);
  void PageNavigationRedirected(ElectronWindow number,
                                ElectronNavigation navigation);
  void PageNavigationCommitted(ElectronWindow number,
                               ElectronNavigationCommit commit);
  void PageLoadFailed(ElectronWindow number, ElectronLoadFailure failure);
  void PageFrameLoaded(ElectronWindow number, ElectronFrame frame);
  void PageFrameCreated(ElectronWindow number,
                        ElectronFrame frame,
                        bool main_frame);
  // Window `number`'s page asked whether a navigation goes on, or whether it
  // leaves though its `beforeunload` asked to stay: the app decides.
  void PageWillNavigate(ElectronWindow number,
                        ElectronNavigation navigation,
                        bool redirect,
                        base::OnceCallback<void(bool)> answered);
  void PageWillPreventUnload(ElectronWindow number,
                             base::OnceCallback<void(bool)> answered);
  void AnswerNavigation(const ElectronNavigationAnswer& answer);
  void AnswerUnload(const ElectronUnloadAnswer& answer);
  void PageContextMenu(ElectronWindow number, ElectronContextMenu menu);
  void CallPage(ElectronPageCall call);
  void PageDevToolsEvent(ElectronWindow number, ElectronDevToolsMessage event);
  void PageDebuggerDetached(ElectronWindow number, std::string reason);
  void PageReported(ElectronWindow number, ElectronPageReport report);
  // One of electron_page_reports.h's requests of a window's page.
  void AskPage(ElectronPageRequest request);
  void SetMenuBar(const ElectronSetMenuBar& bar);
  // The desk id of window `number` when it is a window, not a view, or
  // nothing after refusing `what` of a view.
  std::optional<std::string> WindowIdOf(ElectronWindow number,
                                        std::string_view what);
  void PopupMenu(const ElectronPopupMenu& popup);
  void ClosePopupMenu(const ElectronClosePopupMenu& close);
  void PopupMenuClosed(ElectronWindow number, int popup, int command);
  void ShowMessageBox(const ElectronShowMessageBox& box);
  void CloseMessageBox(const ElectronCloseMessageBox& close);
  void MessageBoxAnswered(ElectronWindow number,
                          int box,
                          int response,
                          bool checkbox_checked);
  // The desk id of window `number`, or nothing after refusing the request.
  std::optional<std::string> IdOf(ElectronWindow number);

  // Applies app.userAgentFallback to the sessions without their own.
  void SetUserAgentFallback(const ElectronSetUserAgentFallback& fallback);
  // service_workers_watch on `session`, in `partition`: answers `done` with
  // the workers running now. See electron_app_sign_ins.cc.
  void WatchServiceWorkers(
      const std::string& session,
      const WebViewPartition& partition,
      base::OnceCallback<void(base::expected<base::Value, std::string>)> done);
  void ServiceWorkerChanged(const std::string& session,
                            const ElectronServiceWorkerChange& change);
  // An answer to one of sign_ins_'s questions.
  void AnswerSignIn(const ElectronSignInReply& reply);

  const raw_ref<ElectronDesk> desk_;
  const Send send_;
  const ElectronEngineInfo engine_;
  // Whether the desk is registering the app's schemes, and the lines the app
  // sent meanwhile, which may name URLs in them.
  bool registering_schemes_ = false;
  std::deque<std::string> held_lines_;
  // app.userAgentFallback; empty leaves pages the engine's.
  std::string user_agent_fallback_;
  // Set by the app's hello.
  std::optional<ElectronHello> hello_;
  // The languages whose dictionaries the engine loaded.
  std::set<std::string> dictionaries_;
  // The app's open windows, by the numbers it gave them.
  std::map<ElectronWindow, Window> windows_;
  // The popup menu each window shows, by the app's number for it.
  std::map<ElectronWindow, int> popups_;
  // The pages' invokes and sendSyncs waiting on the app's handlers, by number.
  struct Invoke {
    ElectronWindow window;
    ElectronAnswer answer;
  };
  std::map<int, Invoke> invokes_;
  int next_invoke_ = 1;
  // The sessions the app has used, by Electron partition, "" its own. Each
  // ends with the app.
  std::map<std::string, std::unique_ptr<ElectronSession>> sessions_;
  // The sessions whose cookies the app watches (cookies_watch), by partition.
  std::map<std::string, std::unique_ptr<ElectronCookieWatch>> cookie_watches_;
  // The pages' protocol requests waiting on the app, by number.
  std::map<int, Pending> fetches_;
  int next_fetch_ = 1;
  // The requests waiting on the app's webRequest listeners, by ask.
  std::map<int, Ask> asks_;
  int next_ask_ = 1;
  // The pages' permission requests waiting on the app's handlers, by ask.
  struct PermissionAsk {
    // Nothing when no window of the app's made it.
    std::optional<ElectronWindow> window;
    base::OnceCallback<void(bool granted)> answered;
  };
  std::map<int, PermissionAsk> permission_asks_;
  int next_permission_ask_ = 1;
  // The pages' downloads the app has not heard are done, by the numbers it
  // knows them by.
  struct Download {
    // Runs with the app's answer; null once it has.
    base::OnceCallback<void(ElectronDownloadAnswer)> decided;
    // Null once the download is gone.
    base::WeakPtr<ElectronDownloadControl> control;
  };
  std::map<int, Download> downloads_;
  int next_download_ = 1;
  // The pages' new windows waiting on the app's window open handlers, by ask.
  struct WindowOpenAsk {
    // The page that asked: its session is the held window's.
    ElectronWindow opener;
    GURL url;
    std::unique_ptr<ElectronHeldPage> held;
  };
  std::map<int, WindowOpenAsk> window_open_asks_;
  int next_window_open_ask_ = 1;
  // The pages' navigations waiting on the app's will-navigate listeners, and
  // their `beforeunload`s on its will-prevent-unload ones, by ask.
  std::map<int, base::OnceCallback<void(bool proceed)>> navigation_asks_;
  int next_navigation_ask_ = 1;
  std::map<int, base::OnceCallback<void(bool unload)>> unload_asks_;
  int next_unload_ask_ = 1;
  // The sessions whose service workers the app watches, by partition.
  std::map<std::string, std::unique_ptr<ElectronServiceWorkerWatch>>
      service_worker_watches_;
  // The pages' sign-in and certificate questions waiting on the app.
  ElectronSignInAsks sign_ins_;
  // The certificates waiting on its checks, by ask.
  std::map<int, base::OnceCallback<void(int result)>> certificate_checks_;
  int next_certificate_check_ = 1;
  // The pages' getDisplayMedia() waiting on the app's handlers, by ask.
  struct DisplayMediaAsk {
    // Nothing when no window of the app's made it.
    std::optional<ElectronWindow> window;
    base::OnceCallback<void(std::optional<ScreenGrant>)> answered;
  };
  std::map<int, DisplayMediaAsk> display_media_asks_;
  int next_display_media_ask_ = 1;
  // The pages' device requests waiting on the app's listeners, by ask.
  struct DeviceAsk {
    // Nothing when no window of the app's made it.
    std::optional<ElectronWindow> window;
    base::OnceCallback<void(std::optional<std::string>)> answered;
  };
  std::map<int, DeviceAsk> device_asks_;
  int next_device_ask_ = 1;
  // The devices waiting on its device permission handlers, by ask.
  std::map<int, base::OnceCallback<void(bool allowed)>> device_permission_asks_;
  int next_device_permission_ask_ = 1;
  base::WeakPtrFactory<ElectronApp> weak_factory_{this};
};

// Which of `sessions`, one storage's in each of an app's connections, answers
// for a load there: the first that `serves`, so a connection that doesn't
// never hides one that does, or else the first.
base::WeakPtr<ElectronSession> ElectronSessionServing(
    const std::vector<base::WeakPtr<ElectronSession>>& sessions,
    base::FunctionRef<bool(const ElectronSession&)> serves);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_H_
