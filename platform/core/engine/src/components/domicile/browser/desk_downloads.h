// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_DESK_DOWNLOADS_H_
#define COMPONENTS_DOMICILE_BROWSER_DESK_DOWNLOADS_H_

#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/memory/raw_ptr.h"
#include "base/observer_list.h"
#include "base/observer_list_types.h"
#include "base/scoped_multi_source_observation.h"
#include "components/domicile/browser/download_file_watch.h"
#include "components/domicile/mojom/downloads.mojom.h"
#include "components/download/public/common/download_item.h"

namespace domicile {

// The desk's downloads, across profiles, kept after the window that started
// each closes. See components/domicile/mojom/downloads.mojom.
//
// WebViewGuest adds each download its page starts, and patch 0307 the ones an
// extension starts. A DownloadItem is the
// profile's, and lives until the profile goes, so an entry outlives its page.
// A finished download leaves the list once its file leaves its path.
class DeskDownloads final : public download::DownloadItem::Observer {
 public:
  // A shell document listening.
  class Observer : public base::CheckedObserver {
   public:
    virtual void OnDownloadsChanged() = 0;
  };

  static DeskDownloads& Get();

  DeskDownloads();
  DeskDownloads(const DeskDownloads&) = delete;
  DeskDownloads& operator=(const DeskDownloads&) = delete;
  ~DeskDownloads() override;

  // Asks the user whether to keep a download that came unencrypted. What it
  // returns takes the question back.
  using AskToKeep = base::RepeatingCallback<base::ScopedClosureRunner(
      const download::DownloadItem& item,
      base::OnceCallback<void(bool)> answered)>;

  // Lists `item`, which the page of browser window `window` started. `window`
  // is empty for a <webview> that is not a browser window. `off_the_record` is
  // true when a private page started it, so the shell can hide it from agents
  // even when it has no window.
  //
  // Chrome holds an insecure download at its end until the user keeps it.
  // `ask_to_keep` runs for one as soon as it has a place to go, and again if it
  // is held again after starting again. The question is taken back if the
  // download ends first.
  //
  // `settled` runs once `item` has nothing left to ask: it has a place to go
  // and is not held as insecure, or it ended. A private one's runs only once it
  // ended: `settled` may close the page that started it, and the last private
  // page takes private downloads with it.
  void Add(download::DownloadItem* item,
           const std::string& window,
           bool off_the_record,
           AskToKeep ask_to_keep,
           base::OnceClosure settled);

  // Lists `item`, which an extension started, unless its page is a <webview>'s
  // and so listed it. An extension's worker has no page. `off_the_record` is as
  // for Add.
  void AddFromExtension(download::DownloadItem* item, bool off_the_record);

  // The listed downloads, oldest first. See IsListed in download_list.h.
  std::vector<mojom::DownloadPtr> List() const;

  // See mojom::Downloads.
  void Cancel(const std::string& id);
  void Retry(const std::string& id);
  void Remove(const std::string& id);
  void Clear();

  void AddObserver(Observer* observer);
  void RemoveObserver(Observer* observer);

 private:
  struct Entry {
    raw_ptr<download::DownloadItem> item;
    std::string window;
    bool off_the_record;
    // Null for one that is never asked about.
    AskToKeep ask_to_keep;
    // The open question's number, or none.
    std::optional<int> asking;
    // Takes the open question back.
    base::ScopedClosureRunner question;
    // Null once it ran.
    base::OnceClosure settled;
    // Its file, once it finished.
    std::unique_ptr<DownloadFileWatch> file;
  };

  // download::DownloadItem::Observer:
  void OnDownloadUpdated(download::DownloadItem* item) override;
  void OnDownloadDestroyed(download::DownloadItem* item) override;

  // Takes the downloads `drop` picks, none in progress, off the list. Deletes
  // what a failed one left on the disk, which nothing else names.
  template <typename Predicate>
  void RemoveDone(Predicate drop);

  // Asks whether to keep `item`, if it is insecure and no question is open.
  void AskIfInsecure(download::DownloadItem* item);

  // Takes back the question about `item`, which ended.
  void TakeBackQuestion(download::DownloadItem* item);

  // Runs the entry's `settled` once `item` has nothing left to ask.
  void SettleIfAnswered(download::DownloadItem* item);

  // Finishes insecure download `id` or cancels it, as the user answered
  // question `question`. Ignores a question that is no longer open.
  void Keep(const std::string& id, int question, bool keep);

  // Watches the file of `item`'s entry, which finished. Watches again if its
  // path changed.
  void WatchFile(download::DownloadItem* item);

  // Stops listing download `id`, whose file left its path.
  void FileGone(const std::string& id);

  // Stops listing the entries `drop` picks, and tells the observers.
  template <typename Predicate>
  void Drop(Predicate drop);

  void Changed();

  std::vector<Entry> entries_;
  // How many questions were asked.
  int questions_ = 0;
  base::ScopedMultiSourceObservation<download::DownloadItem,
                                     download::DownloadItem::Observer>
      observations_{this};
  base::ObserverList<Observer> observers_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_DESK_DOWNLOADS_H_
