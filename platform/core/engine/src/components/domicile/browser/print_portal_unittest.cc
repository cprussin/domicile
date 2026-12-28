// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/print_portal.h"

#include <unistd.h>

#include <array>
#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/test/bind.h"
#include "base/test/run_until.h"
#include "base/test/task_environment.h"
#include "base/test/test_future.h"
#include "dbus/message.h"
#include "dbus/mock_bus.h"
#include "dbus/mock_object_proxy.h"
#include "dbus/object_path.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::_;
using ::testing::NiceMock;

void AppendStep(dbus::MessageWriter& writer,
                uint32_t what,
                const std::vector<PrintPageRange>& pages) {
  writer.AppendUint32(what);
  writer.AppendUint32(215900);
  writer.AppendUint32(279400);
  writer.AppendBool(true);
  dbus::MessageWriter ranges(nullptr);
  writer.OpenArray("(uu)", &ranges);
  for (const PrintPageRange& page : pages) {
    dbus::MessageWriter range(nullptr);
    ranges.OpenStruct(&range);
    range.AppendUint32(page.first);
    range.AppendUint32(page.last);
    ranges.CloseContainer(&range);
  }
  writer.CloseContainer(&ranges);
}

std::optional<PrintStep> StepOf(uint32_t what,
                                const std::vector<PrintPageRange>& pages) {
  std::unique_ptr<dbus::Response> response = dbus::Response::CreateEmpty();
  dbus::MessageWriter writer(response.get());
  AppendStep(writer, what, pages);
  dbus::MessageReader reader(response.get());
  return ReadPrintStep(reader);
}

base::ReadOnlySharedMemoryRegion RegionOf(std::string_view contents) {
  base::MappedReadOnlyRegion memory =
      base::ReadOnlySharedMemoryRegion::Create(contents.size());
  memory.mapping.GetMemoryAsSpan<uint8_t>().copy_from(
      base::as_byte_span(contents));
  return std::move(memory.region);
}

// All of the file a call hands over.
std::string ContentsOf(dbus::MessageReader& reader) {
  base::ScopedFD file;
  EXPECT_TRUE(reader.PopFileDescriptor(&file));
  const base::ScopedFILE stream(fdopen(file.release(), "r"));
  std::string contents;
  EXPECT_TRUE(base::ReadStreamToString(stream.get(), &contents));
  return contents;
}

// The desktop: keeps each call, for a test to look at and answer.
class PrintPortalTest : public testing::Test {
 protected:
  struct Call {
    std::string method;
    std::unique_ptr<dbus::Response> arguments;
    dbus::ObjectProxy::ResponseOrErrorCallback answer;
  };

  PrintPortalTest() {
    ON_CALL(*desktop_, CallMethodWithErrorResponse(_, _, _))
        .WillByDefault(
            [this](dbus::MethodCall* call, int,
                   dbus::ObjectProxy::ResponseOrErrorCallback answer) {
              Keep(call, std::move(answer));
            });
    ON_CALL(*desktop_, CallMethod(_, _, _))
        .WillByDefault([this](dbus::MethodCall* call, int,
                              dbus::ObjectProxy::ResponseCallback) {
          Keep(call, base::DoNothing());
        });
    ON_CALL(*desktop_, SetNameOwnerChangedCallback(_))
        .WillByDefault(
            [this](dbus::ObjectProxy::NameOwnerChangedCallback changed) {
              owner_changed_ = std::move(changed);
            });
    ON_CALL(*desktop_, WaitForServiceToBeAvailable(_))
        .WillByDefault(
            [](dbus::ObjectProxy::WaitForServiceToBeAvailableCallback told) {
              std::move(told).Run(true);
            });
  }

  // The next call, once there is one.
  Call Next() {
    EXPECT_TRUE(base::test::RunUntil([this] { return !calls_.empty(); }));
    Call next = std::move(calls_.front());
    calls_.erase(calls_.begin());
    return next;
  }

  static void AnswerNumber(Call asked, uint32_t number) {
    std::unique_ptr<dbus::Response> response = dbus::Response::CreateEmpty();
    dbus::MessageWriter(response.get()).AppendUint32(number);
    std::move(asked.answer).Run(response.get(), nullptr);
  }

  // Answers `PrintPage` with page 7, and returns the call that waits for its
  // end.
  Call Number(Call asked) {
    AnswerNumber(std::move(asked), 7);
    Call ended = Next();
    EXPECT_EQ(ended.method, "Ended");
    return ended;
  }

  static void AnswerStep(Call asked, uint32_t what) {
    std::unique_ptr<dbus::Response> response = dbus::Response::CreateEmpty();
    dbus::MessageWriter writer(response.get());
    AppendStep(writer, what, {});
    std::move(asked.answer).Run(response.get(), nullptr);
  }

  // Answers a call as a bus does that gave up on it.
  static void TimeOut(Call asked) {
    dbus::MethodCall call("com.domicile_desktop.Print", asked.method);
    call.SetSerial(1);
    const std::unique_ptr<dbus::ErrorResponse> error =
        dbus::ErrorResponse::FromMethodCall(
            &call, "org.freedesktop.DBus.Error.NoReply", "");
    std::move(asked.answer).Run(nullptr, error.get());
  }

  // Answers `NextDocument` with document 3, "%PDF".
  static void GiveDocument(Call asked) {
    std::array<int, 2> ends;
    ASSERT_EQ(pipe(ends.data()), 0);
    base::ScopedFD read(ends[0]);
    base::ScopedFD write(ends[1]);
    ASSERT_TRUE(base::WriteFileDescriptor(write.get(), "%PDF"));
    write.reset();
    std::unique_ptr<dbus::Response> response = dbus::Response::CreateEmpty();
    dbus::MessageWriter writer(response.get());
    writer.AppendUint32(3);
    writer.AppendFileDescriptor(read.get());
    writer.AppendUint32(1275);
    writer.AppendUint32(1650);
    writer.AppendUint32(150);
    std::move(asked.answer).Run(response.get(), nullptr);
  }

  base::test::TaskEnvironment task_environment_;
  scoped_refptr<dbus::MockBus> bus_ =
      base::MakeRefCounted<NiceMock<dbus::MockBus>>(dbus::Bus::Options());
  scoped_refptr<dbus::MockObjectProxy> desktop_ =
      base::MakeRefCounted<NiceMock<dbus::MockObjectProxy>>(
          bus_.get(),
          "org.freedesktop.impl.portal.desktop.domicile",
          dbus::ObjectPath("/org/freedesktop/portal/desktop"));
  std::vector<Call> calls_;
  dbus::ObjectProxy::NameOwnerChangedCallback owner_changed_;

 private:
  void Keep(dbus::MethodCall* call,
            dbus::ObjectProxy::ResponseOrErrorCallback answer) {
    call->SetSerial(++serial_);
    calls_.push_back({call->GetMember(), CopyOf(*call), std::move(answer)});
  }

  // What `call` carries, which goes with the caller's.
  static std::unique_ptr<dbus::Response> CopyOf(dbus::MethodCall& call) {
    std::unique_ptr<dbus::Response> copy = dbus::Response::CreateEmpty();
    dbus::MessageReader reader(&call);
    dbus::MessageWriter writer(copy.get());
    while (reader.HasMoreData()) {
      uint32_t number = 0;
      std::string text;
      base::ScopedFD file;
      if (reader.PopUint32(&number)) {
        writer.AppendUint32(number);
      } else if (reader.PopString(&text)) {
        writer.AppendString(text);
      } else if (reader.PopFileDescriptor(&file)) {
        writer.AppendFileDescriptor(file.get());
      } else {
        ADD_FAILURE() << "a call carries something else";
        break;
      }
    }
    return copy;
  }

  uint32_t serial_ = 0;
};

TEST(PrintStepTest, ReadsWhatIsNext) {
  PrintLayout layout;
  layout.paper = gfx::Size(215900, 279400);
  layout.landscape = true;
  layout.pages = {{1, 2}, {5, 5}};
  EXPECT_EQ(StepOf(0, {{1, 2}, {5, 5}}), PrintStep(layout));
  EXPECT_EQ(StepOf(1, {}), PrintStep(PrintEnd::kPrinted));
  EXPECT_EQ(StepOf(2, {}), PrintStep(PrintEnd::kCanceled));
  EXPECT_EQ(StepOf(3, {}), PrintStep(PrintEnd::kFailed));
}

TEST(PrintStepTest, AMisshapenStepSaysNothing) {
  EXPECT_EQ(StepOf(4, {}), std::nullopt);

  std::unique_ptr<dbus::Response> response = dbus::Response::CreateEmpty();
  dbus::MessageWriter(response.get()).AppendUint32(1);
  dbus::MessageReader reader(response.get());
  EXPECT_EQ(ReadPrintStep(reader), std::nullopt);
}

TEST_F(PrintPortalTest, APageIsDrawnUntilItIsPrinted) {
  base::test::TestFuture<PrintStep> next;
  PrintDialog dialog(desktop_, "A page", next.GetRepeatingCallback());
  Call asked = Next();
  EXPECT_EQ(asked.method, "PrintPage");
  std::string title;
  EXPECT_TRUE(dbus::MessageReader(asked.arguments.get()).PopString(&title));
  EXPECT_EQ(title, "A page");

  Number(std::move(asked));
  asked = Next();
  EXPECT_EQ(asked.method, "Next");
  AnswerStep(std::move(asked), 0);
  EXPECT_TRUE(std::holds_alternative<PrintLayout>(next.Take()));

  dialog.Drawn(RegionOf("%PDF"));
  Call drawn = Next();
  EXPECT_EQ(drawn.method, "Drawn");
  dbus::MessageReader reader(drawn.arguments.get());
  uint32_t page = 0;
  EXPECT_TRUE(reader.PopUint32(&page));
  EXPECT_EQ(page, 7u);
  EXPECT_EQ(ContentsOf(reader), "%PDF");

  AnswerStep(std::move(drawn), 1);
  EXPECT_EQ(next.Take(), PrintStep(PrintEnd::kPrinted));
}

TEST_F(PrintPortalTest, APageThatGoesTakesItsDialogDown) {
  auto dialog =
      std::make_unique<PrintDialog>(desktop_, "A page", base::DoNothing());
  Number(Next());
  EXPECT_EQ(Next().method, "Next");
  dialog.reset();
  EXPECT_EQ(Next().method, "Stop");
}

TEST_F(PrintPortalTest, APageThatGoesBeforeItsNumberTakesItsDialogDown) {
  auto dialog =
      std::make_unique<PrintDialog>(desktop_, "A page", base::DoNothing());
  dialog.reset();
  AnswerNumber(Next(), 7);
  EXPECT_EQ(Next().method, "Stop");
}

TEST_F(PrintPortalTest, ADesktopThatCannotPrintEndsThePrint) {
  base::test::TestFuture<PrintStep> next;
  PrintDialog dialog(desktop_, "A page", next.GetRepeatingCallback());
  std::move(Next().answer).Run(nullptr, nullptr);
  EXPECT_EQ(next.Take(), PrintStep(PrintEnd::kFailed));
}

TEST_F(PrintPortalTest, APageLeftInItsDialogIsAskedAboutAgain) {
  base::test::TestFuture<PrintStep> next;
  PrintDialog dialog(desktop_, "A page", next.GetRepeatingCallback());
  Number(Next());
  TimeOut(Next());
  Call again = Next();
  EXPECT_EQ(again.method, "Next");
  AnswerStep(std::move(again), 2);
  EXPECT_EQ(next.Take(), PrintStep(PrintEnd::kCanceled));
}

TEST_F(PrintPortalTest, APageCanceledAsItIsDrawnEndsOnce) {
  std::vector<PrintStep> steps;
  PrintDialog dialog(desktop_, "A page",
                     base::BindLambdaForTesting([&steps](PrintStep step) {
                       steps.push_back(std::move(step));
                     }));
  Call ended = Number(Next());
  AnswerStep(Next(), 0);
  dialog.Drawn(RegionOf("%PDF"));
  Call drawn = Next();

  AnswerNumber(std::move(ended), 2);
  AnswerStep(std::move(drawn), 2);

  ASSERT_EQ(steps.size(), 2u);
  EXPECT_TRUE(std::holds_alternative<PrintLayout>(steps[0]));
  EXPECT_EQ(steps[1], PrintStep(PrintEnd::kCanceled));
}

TEST_F(PrintPortalTest, AnEndNotYetComeIsAskedAboutAgain) {
  base::test::TestFuture<PrintStep> next;
  PrintDialog dialog(desktop_, "A page", next.GetRepeatingCallback());
  Call ended = Number(Next());
  EXPECT_EQ(Next().method, "Next");
  TimeOut(std::move(ended));
  Call again = Next();
  EXPECT_EQ(again.method, "Ended");
  AnswerNumber(std::move(again), 2);
  EXPECT_EQ(next.Take(), PrintStep(PrintEnd::kCanceled));
}

TEST_F(PrintPortalTest, ATitleDBusCannotCarryIsMended) {
  PrintDialog dialog(desktop_, "A \xEF\xBF\xBF page \xF0\x9F\x96\xA8",
                     base::DoNothing());
  Call asked = Next();
  std::string title;
  EXPECT_TRUE(dbus::MessageReader(asked.arguments.get()).PopString(&title));
  EXPECT_EQ(title, "A \xEF\xBF\xBD page \xF0\x9F\x96\xA8");
}

TEST_F(PrintPortalTest, DocumentsAreConvertedOneAfterAnother) {
  base::test::TestFuture<PrintDocument, PrintDocuments::Converted> convert;
  PrintDocuments documents(desktop_, convert.GetRepeatingCallback());
  Call asked = Next();
  EXPECT_EQ(asked.method, "NextDocument");

  GiveDocument(std::move(asked));
  auto [document, converted] = convert.Take();
  EXPECT_EQ(document.pdf, "%PDF");
  EXPECT_EQ(document.page, gfx::Size(1275, 1650));
  EXPECT_EQ(document.dpi, 150);

  std::move(converted).Run(RegionOf("RaS2"));
  Call answer = Next();
  EXPECT_EQ(answer.method, "Converted");
  dbus::MessageReader reader(answer.arguments.get());
  uint32_t id = 0;
  EXPECT_TRUE(reader.PopUint32(&id));
  EXPECT_EQ(id, 3u);
  EXPECT_EQ(ContentsOf(reader), "RaS2");
  EXPECT_EQ(Next().method, "NextDocument");
}

TEST_F(PrintPortalTest, ADocumentThatIsNoPdfIsAnsweredToo) {
  base::test::TestFuture<PrintDocument, PrintDocuments::Converted> convert;
  PrintDocuments documents(desktop_, convert.GetRepeatingCallback());
  GiveDocument(Next());
  auto [document, converted] = convert.Take();
  std::move(converted).Run(base::ReadOnlySharedMemoryRegion());
  EXPECT_EQ(Next().method, "NotConverted");
  EXPECT_EQ(Next().method, "NextDocument");
}

TEST_F(PrintPortalTest, DocumentsAreAskedForAgainWhenNoneCame) {
  PrintDocuments documents(desktop_, base::DoNothing());
  TimeOut(Next());
  EXPECT_EQ(Next().method, "NextDocument");
}

TEST_F(PrintPortalTest, DocumentsAreAskedForAgainWhenTheDesktopReturns) {
  PrintDocuments documents(desktop_, base::DoNothing());
  std::move(Next().answer).Run(nullptr, nullptr);
  EXPECT_TRUE(calls_.empty());

  owner_changed_.Run("", ":1.2");
  EXPECT_EQ(Next().method, "NextDocument");
}

}  // namespace
}  // namespace domicile
