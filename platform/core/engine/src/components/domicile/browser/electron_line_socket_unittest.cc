// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_line_socket.h"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/memory/raw_ref.h"
#include "base/memory/scoped_refptr.h"
#include "base/run_loop.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/test/task_environment.h"
#include "net/base/completion_once_callback.h"
#include "net/base/io_buffer.h"
#include "net/base/net_errors.h"
#include "net/log/net_log_with_source.h"
#include "net/socket/next_proto.h"
#include "net/socket/stream_socket.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// The app's end of the connection, which outlives the engine's.
struct App {
  // What the app says, a read each, and whether it then closes.
  std::vector<std::string> says;
  bool closes = false;
  // Whether the app reads what it is sent.
  bool reads = true;

  std::string heard;
  size_t said = 0;
  // The write waiting for the app to read, if one is.
  scoped_refptr<net::IOBuffer> unread;
  int unread_size = 0;
  net::CompletionOnceCallback written;

  // Reads the write that waits, and any that follow.
  void Read() {
    reads = true;
    heard.append(unread->data(), static_cast<size_t>(unread_size));
    unread = nullptr;
    std::move(written).Run(unread_size);
  }
};

// The engine's end, whose reads and writes finish at once when they can, as a
// Unix socket's do.
class FakeSocket final : public net::StreamSocket {
 public:
  explicit FakeSocket(App& app) : app_(app) {}

  // net::Socket:
  int Read(net::IOBuffer* buffer,
           int size,
           net::CompletionOnceCallback callback) override {
    if (app_->said < app_->says.size()) {
      const std::string& bytes = app_->says[app_->said++];
      std::ranges::copy(bytes, buffer->data());
      return static_cast<int>(bytes.size());
    }
    return app_->closes ? 0 : net::ERR_IO_PENDING;
  }
  int Write(net::IOBuffer* buffer,
            int size,
            net::CompletionOnceCallback callback,
            const net::NetworkTrafficAnnotationTag& annotation) override {
    if (!app_->reads) {
      app_->unread = buffer;
      app_->unread_size = size;
      app_->written = std::move(callback);
      return net::ERR_IO_PENDING;
    }
    app_->heard.append(buffer->data(), static_cast<size_t>(size));
    return size;
  }
  int SetReceiveBufferSize(int32_t size) override { return net::OK; }
  int SetSendBufferSize(int32_t size) override { return net::OK; }

  // net::StreamSocket:
  int Connect(net::CompletionOnceCallback callback) override {
    return net::OK;
  }
  void Disconnect() override {}
  bool IsConnected() const override { return true; }
  bool IsConnectedAndIdle() const override { return true; }
  int GetPeerAddress(net::IPEndPoint* address) const override {
    return net::ERR_ADDRESS_INVALID;
  }
  int GetLocalAddress(net::IPEndPoint* address) const override {
    return net::ERR_ADDRESS_INVALID;
  }
  const net::NetLogWithSource& NetLog() const override { return net_log_; }
  bool WasEverUsed() const override { return true; }
  net::NextProto GetNegotiatedProtocol() const override {
    return net::NextProto::kProtoUnknown;
  }
  bool GetSSLInfo(net::SSLInfo* info) override { return false; }
  int64_t GetTotalReceivedBytes() const override { return 0; }
  void ApplySocketTag(const net::SocketTag& tag) override {}

 private:
  const raw_ref<App> app_;
  net::NetLogWithSource net_log_;
};

class ElectronLineSocketTest : public testing::Test {
 protected:
  void Start(size_t most_waiting = kMostWaitingForAnElectronApp) {
    socket_ = std::make_unique<ElectronLineSocket>(
        std::make_unique<FakeSocket>(app_),
        base::BindRepeating(
            [](std::vector<std::string>* heard, std::string line) {
              heard->push_back(std::move(line));
            },
            &heard_),
        base::BindOnce(
            [](std::unique_ptr<ElectronLineSocket>* socket) {
              socket->reset();
            },
            &socket_),
        most_waiting);
    socket_->Start();
  }

  base::test::SingleThreadTaskEnvironment task_environment_;
  App app_;
  std::vector<std::string> heard_;
  std::unique_ptr<ElectronLineSocket> socket_;
};

using Lines = std::vector<std::string>;

TEST_F(ElectronLineSocketTest, HearsTheAppsLinesUntilItCloses) {
  app_.says = {"on", "e\ntwo\nth", "ree\n"};
  app_.closes = true;

  Start();

  EXPECT_EQ(heard_, (Lines{"one", "two", "three"}));
  EXPECT_FALSE(socket_);
}

TEST_F(ElectronLineSocketTest, AnAppThatNeverStopsTalkingYieldsTheThread) {
  app_.says = Lines(100'000, "a\n");

  Start();

  EXPECT_LT(heard_.size(), 1'000u);
  base::RunLoop().RunUntilIdle();
  EXPECT_EQ(heard_.size(), 100'000u);
}

TEST_F(ElectronLineSocketTest, ABacklogIsWrittenInOrderAndYieldsTheThread) {
  app_.reads = false;
  Start();
  std::string sent;
  for (int i = 0; i < 100'000; ++i) {
    const std::string line = base::StrCat({base::NumberToString(i), "\n"});
    sent += line;
    socket_->Send(line);
  }

  app_.Read();

  EXPECT_LT(app_.heard.size(), 1'000u);
  base::RunLoop().RunUntilIdle();
  EXPECT_EQ(app_.heard, sent);
}

TEST_F(ElectronLineSocketTest, AnAppThatStopsReadingIsLetGoPastTheLimit) {
  app_.reads = false;
  Start(/*most_waiting=*/8);

  // The first is being written, so it no longer waits.
  socket_->Send("one\n");
  socket_->Send("two\n");
  socket_->Send("six\n");
  ASSERT_TRUE(socket_);
  socket_->Send("ten\n");

  EXPECT_FALSE(socket_);
}

}  // namespace
}  // namespace domicile
