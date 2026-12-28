// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_downloads.h"

#include <string>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/test/bind.h"
#include "base/test/task_environment.h"
#include "components/domicile/mojom/downloads.mojom.h"
#include "components/download/public/common/download_item.h"
#include "components/download/public/common/mock_download_item.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"

namespace domicile {
namespace {

using download::DownloadItem;
using testing::_;
using testing::IsEmpty;
using testing::NiceMock;
using testing::Return;
using testing::ReturnRef;
using testing::SizeIs;

class DeskDownloadsTest : public testing::Test {
 protected:
  DeskDownloadsTest() {
    Describe(item_);
    downloads_.Add(&item_, "1", /*off_the_record=*/false,
                   base::BindRepeating(
                       [](DeskDownloadsTest* test, const DownloadItem&,
                          base::OnceCallback<void(bool)> answered) {
                         ++test->asked_;
                         test->answer_ = std::move(answered);
                         return base::ScopedClosureRunner(base::BindOnce(
                             [](int* taken_back) { ++*taken_back; },
                             base::Unretained(&test->taken_back_)));
                       },
                       base::Unretained(this)),
                   base::BindOnce([](int* settled) { ++*settled; },
                                  base::Unretained(&settled_)));
  }

  int SettledAfterUpdate() {
    item_.NotifyObserversDownloadUpdated();
    task_environment_.RunUntilIdle();
    return settled_;
  }

  void Describe(NiceMock<download::MockDownloadItem>& item) {
    ON_CALL(item, GetGuid()).WillByDefault(ReturnRef(id_));
    ON_CALL(item, GetTargetFilePath()).WillByDefault(ReturnRef(path_));
    ON_CALL(item, GetTabUrl()).WillByDefault(ReturnRef(page_));
    ON_CALL(item, GetState()).WillByDefault(Return(DownloadItem::IN_PROGRESS));
  }

  void Is(DownloadItem::DownloadState state) {
    ON_CALL(item_, GetState()).WillByDefault(Return(state));
  }

  void ArrivesInsecurely() {
    ON_CALL(item_, IsInsecure()).WillByDefault(Return(true));
    item_.NotifyObserversDownloadUpdated();
  }

  base::test::SingleThreadTaskEnvironment task_environment_;
  const std::string id_ = "a download";
  const base::FilePath no_path_;
  const base::FilePath path_{"/home/me/manual.pdf"};
  const GURL page_{"http://router.test/"};
  NiceMock<download::MockDownloadItem> item_;
  int asked_ = 0;
  int taken_back_ = 0;
  int settled_ = 0;
  base::OnceCallback<void(bool)> answer_;
  DeskDownloads downloads_;
};

TEST_F(DeskDownloadsTest, AnInsecureDownloadFinishesOnceTheUserKeepsIt) {
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(asked_, 0);

  ArrivesInsecurely();
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(asked_, 1);

  EXPECT_CALL(item_, ValidateInsecureDownload());
  EXPECT_CALL(item_, Cancel(_)).Times(0);
  std::move(answer_).Run(true);
  task_environment_.RunUntilIdle();

  // Answered, so there is no question to take back.
  Is(DownloadItem::INTERRUPTED);
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(taken_back_, 0);
}

TEST_F(DeskDownloadsTest, CancelingADownloadTakesItsQuestionBack) {
  ArrivesInsecurely();
  EXPECT_EQ(taken_back_, 0);

  Is(DownloadItem::CANCELLED);
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(taken_back_, 1);
}

TEST_F(DeskDownloadsTest, AFailedDownloadTakesItsQuestionBack) {
  ArrivesInsecurely();

  Is(DownloadItem::INTERRUPTED);
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(taken_back_, 1);
}

TEST_F(DeskDownloadsTest, AFailedDownloadStartsAgain) {
  Is(DownloadItem::INTERRUPTED);
  EXPECT_FALSE(downloads_.List()[0]->can_retry);
  ON_CALL(item_, CanResume()).WillByDefault(Return(true));
  EXPECT_TRUE(downloads_.List()[0]->can_retry);

  EXPECT_CALL(item_, Resume(/*user_resume=*/true));
  downloads_.Retry(id_);
  downloads_.Retry("another download");
}

TEST_F(DeskDownloadsTest, ADownloadThatCannotStartAgainDoesNot) {
  EXPECT_CALL(item_, Resume(_)).Times(0);
  Is(DownloadItem::INTERRUPTED);
  downloads_.Retry(id_);

  // A paused download can resume, and has not failed.
  Is(DownloadItem::IN_PROGRESS);
  ON_CALL(item_, CanResume()).WillByDefault(Return(true));
  EXPECT_FALSE(downloads_.List()[0]->can_retry);
  downloads_.Retry(id_);
}

TEST_F(DeskDownloadsTest, AnInsecureDownloadThatStartsAgainIsAskedAboutAgain) {
  ArrivesInsecurely();
  base::OnceCallback<void(bool)> first = std::move(answer_);
  Is(DownloadItem::INTERRUPTED);
  item_.NotifyObserversDownloadUpdated();

  Is(DownloadItem::IN_PROGRESS);
  item_.NotifyObserversDownloadUpdated();
  EXPECT_EQ(asked_, 2);

  // The first question's answer, late, says nothing about the second.
  EXPECT_CALL(item_, Cancel(_)).Times(0);
  EXPECT_CALL(item_, ValidateInsecureDownload()).Times(0);
  std::move(first).Run(false);
  task_environment_.RunUntilIdle();
  testing::Mock::VerifyAndClearExpectations(&item_);

  EXPECT_CALL(item_, ValidateInsecureDownload());
  std::move(answer_).Run(true);
  task_environment_.RunUntilIdle();
}

TEST_F(DeskDownloadsTest, AnInsecureDownloadNotKeptIsCanceled) {
  ArrivesInsecurely();

  EXPECT_CALL(item_, ValidateInsecureDownload()).Times(0);
  EXPECT_CALL(item_, Cancel(/*from_user=*/true));
  // Unanswered, as when its window closes.
  answer_.Reset();
  task_environment_.RunUntilIdle();
}

TEST_F(DeskDownloadsTest, ListCarriesTheWindowAndWhetherItIsPrivate) {
  // A second download from a private window.
  NiceMock<download::MockDownloadItem> private_item;
  const std::string private_id = "a private download";
  const base::FilePath private_path{"/home/me/secret.pdf"};
  const GURL private_page{"http://private.test/"};
  ON_CALL(private_item, GetGuid()).WillByDefault(ReturnRef(private_id));
  ON_CALL(private_item, GetTargetFilePath())
      .WillByDefault(ReturnRef(private_path));
  ON_CALL(private_item, GetTabUrl()).WillByDefault(ReturnRef(private_page));
  ON_CALL(private_item, GetState())
      .WillByDefault(Return(DownloadItem::IN_PROGRESS));
  downloads_.Add(&private_item, "2", /*off_the_record=*/true,
                 DeskDownloads::AskToKeep(), base::DoNothing());

  std::vector<mojom::DownloadPtr> listed = downloads_.List();
  ASSERT_EQ(listed.size(), 2u);
  EXPECT_EQ(listed[0]->window, "1");
  EXPECT_FALSE(listed[0]->off_the_record);
  EXPECT_EQ(listed[1]->window, "2");
  EXPECT_TRUE(listed[1]->off_the_record);
}

TEST_F(DeskDownloadsTest, AnExtensionsDownloadIsListedOnce) {
  downloads_.AddFromExtension(&item_, /*off_the_record=*/false);
  EXPECT_THAT(downloads_.List(), SizeIs(1));

  NiceMock<download::MockDownloadItem> workers;
  Describe(workers);
  downloads_.AddFromExtension(&workers, /*off_the_record=*/true);
  EXPECT_THAT(downloads_.List(), SizeIs(2));
  EXPECT_EQ(downloads_.List()[1]->window, "");
  EXPECT_TRUE(downloads_.List()[1]->off_the_record);
}

TEST_F(DeskDownloadsTest, RemovingAFailedDownloadDeletesItsPartialFile) {
  Is(DownloadItem::INTERRUPTED);
  // As the item does it: updated, then gone.
  EXPECT_CALL(item_, Remove()).WillOnce([this] {
    Is(DownloadItem::CANCELLED);
    item_.NotifyObserversDownloadUpdated();
  });
  downloads_.Remove(id_);
  EXPECT_THAT(downloads_.List(), IsEmpty());
}

TEST_F(DeskDownloadsTest, ClearingKeepsFinishedFilesAndWhatIsInProgress) {
  NiceMock<download::MockDownloadItem> finished;
  Describe(finished);
  downloads_.AddFromExtension(&finished, /*off_the_record=*/false);
  ON_CALL(finished, GetState()).WillByDefault(Return(DownloadItem::COMPLETE));

  EXPECT_CALL(finished, Remove()).Times(0);
  EXPECT_CALL(item_, Remove()).Times(0);
  downloads_.Clear();
  EXPECT_THAT(downloads_.List(), SizeIs(1));
}

TEST_F(DeskDownloadsTest, AnAnswerAfterTheDownloadFailedDoesNothing) {
  ArrivesInsecurely();
  Is(DownloadItem::INTERRUPTED);
  item_.NotifyObserversDownloadUpdated();

  EXPECT_CALL(item_, ValidateInsecureDownload()).Times(0);
  EXPECT_CALL(item_, Cancel(_)).Times(0);
  std::move(answer_).Run(true);
  task_environment_.RunUntilIdle();
}

TEST_F(DeskDownloadsTest, ADownloadSettlesOnceItHasAPlaceToGo) {
  ON_CALL(item_, GetTargetFilePath()).WillByDefault(ReturnRef(no_path_));
  EXPECT_EQ(SettledAfterUpdate(), 0);

  ON_CALL(item_, GetTargetFilePath()).WillByDefault(ReturnRef(path_));
  EXPECT_EQ(SettledAfterUpdate(), 1);
  EXPECT_EQ(SettledAfterUpdate(), 1);
}

// Its page closes as it settles, and may be the last private one, which would
// cancel it.
TEST_F(DeskDownloadsTest, APrivateDownloadSettlesOnceItEnds) {
  NiceMock<download::MockDownloadItem> item;
  Describe(item);
  int settled = 0;
  downloads_.Add(&item, "2", /*off_the_record=*/true,
                 DeskDownloads::AskToKeep(),
                 base::BindLambdaForTesting([&settled] { ++settled; }));
  item.NotifyObserversDownloadUpdated();
  task_environment_.RunUntilIdle();
  EXPECT_EQ(settled, 0);

  ON_CALL(item, GetState()).WillByDefault(Return(DownloadItem::INTERRUPTED));
  item.NotifyObserversDownloadUpdated();
  task_environment_.RunUntilIdle();
  EXPECT_EQ(settled, 1);
}

TEST_F(DeskDownloadsTest, AnInsecureDownloadSettlesOnceTheUserKeepsIt) {
  ON_CALL(item_, IsInsecure()).WillByDefault(Return(true));
  EXPECT_EQ(SettledAfterUpdate(), 0);

  ON_CALL(item_, IsInsecure()).WillByDefault(Return(false));
  EXPECT_EQ(SettledAfterUpdate(), 1);
}

TEST_F(DeskDownloadsTest, ADownloadCanceledBeforeItHasAPlaceSettles) {
  ON_CALL(item_, GetTargetFilePath()).WillByDefault(ReturnRef(no_path_));
  Is(DownloadItem::CANCELLED);
  EXPECT_EQ(SettledAfterUpdate(), 1);
}

}  // namespace
}  // namespace domicile
