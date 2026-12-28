// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_downloads.h"

#include <algorithm>
#include <memory>
#include <tuple>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/logging.h"
#include "base/no_destructor.h"
#include "base/notreached.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "components/domicile/browser/download_list.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "url/gurl.h"

namespace domicile {

namespace {

DownloadStage StageOf(download::DownloadItem::DownloadState state) {
  switch (state) {
    case download::DownloadItem::IN_PROGRESS:
      return DownloadStage::kInProgress;
    case download::DownloadItem::COMPLETE:
      return DownloadStage::kComplete;
    case download::DownloadItem::INTERRUPTED:
      return DownloadStage::kFailed;
    case download::DownloadItem::CANCELLED:
      return DownloadStage::kCanceled;
    case download::DownloadItem::MAX_DOWNLOAD_STATE:
      NOTREACHED();
  }
}

// The state of a listed download. A canceled one is never listed.
mojom::DownloadState StateOf(DownloadStage stage) {
  switch (stage) {
    case DownloadStage::kInProgress:
      return mojom::DownloadState::kInProgress;
    case DownloadStage::kComplete:
      return mojom::DownloadState::kComplete;
    case DownloadStage::kFailed:
      return mojom::DownloadState::kFailed;
    case DownloadStage::kCanceled:
      NOTREACHED();
  }
}

bool InProgress(const download::DownloadItem& item) {
  return item.GetState() == download::DownloadItem::IN_PROGRESS;
}

// Not CanResume alone, which is also true for a paused one.
bool CanRetry(const download::DownloadItem& item) {
  return item.GetState() == download::DownloadItem::INTERRUPTED &&
         item.CanResume();
}

}  // namespace

// static
DeskDownloads& DeskDownloads::Get() {
  static base::NoDestructor<DeskDownloads> downloads;
  return *downloads;
}

DeskDownloads::DeskDownloads() = default;
DeskDownloads::~DeskDownloads() = default;

template <typename Predicate>
void DeskDownloads::Drop(Predicate drop) {
  std::erase_if(entries_, [this, &drop](const Entry& entry) {
    if (!drop(*entry.item)) {
      return false;
    }
    observations_.RemoveObservation(entry.item);
    return true;
  });
  Changed();
}

template <typename Predicate>
void DeskDownloads::RemoveDone(Predicate drop) {
  std::vector<download::DownloadItem*> failed;
  for (const Entry& entry : entries_) {
    if (entry.item->GetState() == download::DownloadItem::INTERRUPTED &&
        drop(*entry.item)) {
      failed.push_back(entry.item);
    }
  }
  Drop([&drop](const download::DownloadItem& item) {
    return !InProgress(item) && drop(item);
  });
  // Off the list first: removing an item updates and destroys it.
  for (download::DownloadItem* item : failed) {
    item->Remove();
  }
}

void DeskDownloads::Add(download::DownloadItem* item,
                        const std::string& window,
                        bool off_the_record,
                        AskToKeep ask_to_keep,
                        base::OnceClosure settled) {
  entries_.push_back({.item = item,
                      .window = window,
                      .off_the_record = off_the_record,
                      .ask_to_keep = std::move(ask_to_keep),
                      .settled = std::move(settled)});
  observations_.AddObservation(item);
  // Logged for guard-webview-download.sh.
  LOG(INFO) << "domicile: the desk listed a download from browser window \""
            << window << "\".";
  Changed();
}

void DeskDownloads::AddFromExtension(download::DownloadItem* item,
                                     bool off_the_record) {
  if (!observations_.IsObservingSource(item)) {
    // Chrome trusts an extension's downloads, so none is held to be kept.
    Add(item, /*window=*/std::string(), off_the_record, AskToKeep(),
        base::DoNothing());
  }
}

std::vector<mojom::DownloadPtr> DeskDownloads::List() const {
  std::vector<mojom::DownloadPtr> listed;
  for (const Entry& entry : entries_) {
    const download::DownloadItem& item = *entry.item;
    const DownloadStage stage = StageOf(item.GetState());
    if (!IsListed({.stage = stage,
                   .has_target = !item.GetTargetFilePath().empty()})) {
      continue;
    }
    listed.push_back(mojom::Download::New(
        item.GetGuid(), StateOf(stage), item.GetTargetFilePath().AsUTF8Unsafe(),
        item.GetReceivedBytes(), item.GetTotalBytes(), entry.window,
        item.GetTabUrl(), entry.off_the_record,
        CanRetry(item)));
  }
  return listed;
}

void DeskDownloads::Cancel(const std::string& id) {
  auto entry = std::ranges::find_if(entries_, [&id](const Entry& entry) {
    return entry.item->GetGuid() == id;
  });
  if (entry != entries_.end() && InProgress(*entry->item)) {
    // Its update drops it.
    entry->item->Cancel(/*user_cancel=*/true);
  }
}

void DeskDownloads::Retry(const std::string& id) {
  auto entry = std::ranges::find_if(entries_, [&id](const Entry& entry) {
    return entry.item->GetGuid() == id;
  });
  if (entry != entries_.end() && CanRetry(*entry->item)) {
    entry->item->Resume(/*user_resume=*/true);
  }
}

void DeskDownloads::Remove(const std::string& id) {
  RemoveDone(
      [&id](const download::DownloadItem& item) { return item.GetGuid() == id; });
}

void DeskDownloads::Clear() {
  RemoveDone([](const download::DownloadItem&) { return true; });
}

void DeskDownloads::AddObserver(Observer* observer) {
  observers_.AddObserver(observer);
}

void DeskDownloads::RemoveObserver(Observer* observer) {
  observers_.RemoveObserver(observer);
}

void DeskDownloads::OnDownloadUpdated(download::DownloadItem* item) {
  // First, because a canceled download's entry goes below.
  SettleIfAnswered(item);
  switch (item->GetState()) {
    case download::DownloadItem::IN_PROGRESS:
      AskIfInsecure(item);
      Changed();
      break;
    case download::DownloadItem::INTERRUPTED:
      TakeBackQuestion(item);
      Changed();
      break;
    case download::DownloadItem::COMPLETE:
      TakeBackQuestion(item);
      WatchFile(item);
      Changed();
      break;
    case download::DownloadItem::CANCELLED:
      // Never listed again, so not kept. Its question goes with its entry.
      Drop([item](const download::DownloadItem& listed) {
        return &listed == item;
      });
      break;
    case download::DownloadItem::MAX_DOWNLOAD_STATE:
      NOTREACHED();
  }
}

void DeskDownloads::AskIfInsecure(download::DownloadItem* item) {
  auto entry = std::ranges::find_if(
      entries_, [item](const Entry& entry) { return entry.item == item; });
  if (!item->IsInsecure() || entry->ask_to_keep.is_null() ||
      entry->asking.has_value()) {
    return;
  }
  // Answered on a later task: this runs while the item tells its observers,
  // and keeping or canceling it tells them again. Not kept if the window closes
  // unanswered. Unretained: DeskDownloads is never destroyed.
  entry->asking = ++questions_;
  auto keep = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindPostTaskToCurrentDefault(
          base::BindOnce(&DeskDownloads::Keep, base::Unretained(this),
                         item->GetGuid(), *entry->asking)),
      false);
  entry->question = entry->ask_to_keep.Run(*item, std::move(keep));
}

void DeskDownloads::TakeBackQuestion(download::DownloadItem* item) {
  auto entry = std::ranges::find_if(
      entries_, [item](const Entry& entry) { return entry.item == item; });
  entry->asking.reset();
  entry->question.RunAndReset();
}

void DeskDownloads::SettleIfAnswered(download::DownloadItem* item) {
  auto entry = std::ranges::find_if(
      entries_, [item](const Entry& entry) { return entry.item == item; });
  if (InProgress(*item) && (item->GetTargetFilePath().empty() ||
                            item->IsInsecure() || entry->off_the_record)) {
    return;
  }
  if (!entry->settled.is_null()) {
    // On a later task: this runs while the item tells its observers, and the
    // closure may close the page that started it.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, std::move(entry->settled));
  }
}

void DeskDownloads::Keep(const std::string& id, int question, bool keep) {
  auto entry = std::ranges::find_if(entries_, [&id](const Entry& entry) {
    return entry.item->GetGuid() == id;
  });
  // Canceled or failed while the user was asked. A failed one may have started
  // again since.
  if (entry == entries_.end() || entry->asking != question) {
    return;
  }
  LOG(INFO) << "domicile: an insecure download was "
            << (keep ? "kept." : "not kept.");
  entry->asking.reset();
  std::ignore = entry->question.Release();
  if (keep) {
    entry->item->ValidateInsecureDownload();
  } else {
    entry->item->Cancel(/*user_cancel=*/true);
  }
}

void DeskDownloads::WatchFile(download::DownloadItem* item) {
  auto entry = std::ranges::find_if(
      entries_, [item](const Entry& entry) { return entry.item == item; });
  const base::FilePath& path = item->GetTargetFilePath();
  if (entry->file == nullptr || entry->file->path() != path) {
    // Unretained: the entry owns the watch, which never runs `gone` once
    // destroyed, and DeskDownloads is never destroyed.
    entry->file = std::make_unique<DownloadFileWatch>(
        path, base::BindOnce(&DeskDownloads::FileGone, base::Unretained(this),
                             item->GetGuid()));
  }
}

void DeskDownloads::FileGone(const std::string& id) {
  VLOG(1) << "domicile: a finished download's file left its path, so the "
             "desk stopped listing it.";
  // Destroys the watch that called this.
  Drop([&id](const download::DownloadItem& item) {
    return item.GetGuid() == id;
  });
}

void DeskDownloads::OnDownloadDestroyed(download::DownloadItem* item) {
  Drop([item](const download::DownloadItem& listed) {
    return &listed == item;
  });
}

void DeskDownloads::Changed() {
  for (Observer& observer : observers_) {
    observer.OnDownloadsChanged();
  }
}

}  // namespace domicile
