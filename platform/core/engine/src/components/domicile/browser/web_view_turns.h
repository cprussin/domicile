// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_TURNS_H_
#define COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_TURNS_H_

#include <map>
#include <optional>

#include "base/containers/circular_deque.h"
#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"

namespace domicile {

// What a page in an app window's <webview> asks the user, each a question the
// window's element shows one at a time.
enum class WebViewQuestion {
  kPermission,
  kDevice,
  kDialog,
  kExternalApp,
  kSignIn,
  kPrompt,
  kIdentity,
  kPicker,
};

// Takes the questions of the pages in one app window in turn. They share the
// window's element, which drops the question it shows for the next of its kind:
// without turns, a second page's question answers the first's unseen.
class WebViewTurns {
 public:
  // Shows a question. `answered` runs once it is answered, or dropped.
  using Show = base::OnceCallback<void(base::OnceClosure answered)>;

  WebViewTurns();
  WebViewTurns(const WebViewTurns&) = delete;
  WebViewTurns& operator=(const WebViewTurns&) = delete;
  ~WebViewTurns();

  // A number for a page that asks, or for one of its questions that waits for
  // its others.
  int Join();

  // Runs `show` once no other page's `question` is up. A page's new one takes
  // the place of its last. A picker takes any page's place: the user opened it
  // just now.
  void Ask(WebViewQuestion question, int asker, Show show);

  // Drops `asker`'s `question`. True if it was up, for the caller to take it
  // off the element.
  bool Withdraw(WebViewQuestion question, int asker);

  // Whether `asker`'s `question` is the one up.
  bool IsUp(WebViewQuestion question, int asker) const;

 private:
  struct Up {
    int asker;
    // Which showing, as a late answer to an earlier one ends nothing.
    int showing;
  };
  struct Waiting {
    int asker;
    Show show;
  };
  struct Line {
    std::optional<Up> up;
    base::circular_deque<Waiting> waiting;
  };

  void Start(WebViewQuestion question, int asker, Show show);
  void Answered(WebViewQuestion question, int showing);
  // Shows the next one soon, not at once: the element may be going, which is
  // what answered the last.
  void NextSoon(WebViewQuestion question);
  void Next(WebViewQuestion question);

  std::map<WebViewQuestion, Line> lines_;
  int last_asker_ = 0;
  int last_showing_ = 0;
  base::WeakPtrFactory<WebViewTurns> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_TURNS_H_
