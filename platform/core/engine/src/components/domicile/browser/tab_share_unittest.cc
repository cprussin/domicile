// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/tab_share.h"

#include <memory>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/test/bind.h"
#include "content/public/browser/desktop_media_id.h"
#include "content/public/browser/media_stream_request.h"
#include "content/public/browser/web_contents_media_capture_id.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// Whether a TabShare reports a capture now, and what ends or changes it.
struct Listed {
  bool shared = false;
  base::RepeatingClosure stop;
  content::MediaStreamUI::SourceCallback change;
};

std::unique_ptr<TabShare> ShareInto(Listed& listed) {
  return std::make_unique<TabShare>(base::BindLambdaForTesting(
      [&listed](base::RepeatingClosure stop,
                content::MediaStreamUI::SourceCallback change) {
        listed.shared = true;
        listed.stop = std::move(stop);
        listed.change = std::move(change);
        return base::ScopedClosureRunner(
            base::BindLambdaForTesting([&listed] { listed.shared = false; }));
      }));
}

void Start(TabShare& share,
           base::RepeatingClosure stop,
           content::MediaStreamUI::SourceCallback change = {}) {
  share.OnStarted(std::move(stop), std::move(change), "label", {}, {});
}

TEST(TabShareTest, AWindowIsSharedFromTheCapturesStartToItsEnd) {
  Listed listed;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  EXPECT_FALSE(listed.shared);

  Start(*share, base::DoNothing());
  EXPECT_TRUE(listed.shared);

  share.reset();
  EXPECT_FALSE(listed.shared);
}

TEST(TabShareTest, StoppingTheShareEndsTheCapture) {
  Listed listed;
  bool stopped = false;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  Start(*share, base::BindLambdaForTesting([&stopped] { stopped = true; }));

  listed.stop.Run();
  EXPECT_TRUE(stopped);
}

TEST(TabShareTest, ACaptureChangesToAnotherTab) {
  const content::DesktopMediaID other(
      content::DesktopMediaID::TYPE_WEB_CONTENTS,
      content::DesktopMediaID::kNullId,
      content::WebContentsMediaCaptureId(7, 8));
  Listed listed;
  content::DesktopMediaID shown;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  Start(*share, base::DoNothing(),
        base::BindLambdaForTesting([&shown](const content::DesktopMediaID& tab,
                                            bool) { shown = tab; }));

  listed.change.Run(other, /*captured_surface_control_active=*/false);
  EXPECT_EQ(shown, other);
}

TEST(TabShareTest, ACaptureItsPageKeepsOnOneTabReportsNoChange) {
  Listed listed;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  Start(*share, base::DoNothing());

  EXPECT_TRUE(listed.shared);
  EXPECT_TRUE(listed.change.is_null());
}

}  // namespace
}  // namespace domicile
