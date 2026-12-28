// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/command_server.h"

#include <algorithm>
#include <cstdint>
#include <deque>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/functional/bind.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/ref_counted.h"
#include "base/memory/scoped_refptr.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "components/domicile/browser/command_protocol.h"
#include "net/base/completion_once_callback.h"
#include "net/base/io_buffer.h"
#include "net/base/net_errors.h"
#include "net/log/net_log_with_source.h"
#include "net/socket/next_proto.h"
#include "net/socket/server_socket.h"
#include "net/socket/stream_socket.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// The client's end of a connection, which outlives the server's.
class Client : public base::RefCounted<Client> {
 public:
  // Sends `text`, as far as the server reads it.
  void Say(std::string_view text) {
    unread_ += text;
    if (reading_) {
      std::move(reading_).Run(Fill(*into_, into_size_));
    }
  }

  int Read(net::IOBuffer* into, int size, net::CompletionOnceCallback done) {
    if (!unread_.empty()) {
      return Fill(*into, size);
    }
    if (hung_up_) {
      return 0;
    }
    into_ = into;
    into_size_ = size;
    reading_ = std::move(done);
    return net::ERR_IO_PENDING;
  }

  int Write(net::IOBuffer* from, int size) {
    if (!reads_replies_) {
      return net::ERR_IO_PENDING;
    }
    // A few bytes at a time, as a full socket buffer takes them.
    const int taken = std::min(size, 7);
    heard_ += std::string_view(from->data(), static_cast<size_t>(taken));
    return taken;
  }

  void Closed() {
    closed_ = true;
    reading_.Reset();
  }

  bool reads_replies_ = true;
  bool hung_up_ = false;
  bool closed_ = false;
  std::string heard_;

 private:
  friend class base::RefCounted<Client>;
  ~Client() = default;

  int Fill(net::IOBuffer& into, int size) {
    const size_t taken = std::min(unread_.size(), static_cast<size_t>(size));
    into.span().copy_prefix_from(base::as_byte_span(unread_).first(taken));
    unread_.erase(0, taken);
    return static_cast<int>(taken);
  }

  std::string unread_;
  scoped_refptr<net::IOBuffer> into_;
  int into_size_ = 0;
  net::CompletionOnceCallback reading_;
};

// The server's end of a connection to a Client.
class FakeStream : public net::StreamSocket {
 public:
  explicit FakeStream(scoped_refptr<Client> client)
      : client_(std::move(client)) {}
  ~FakeStream() override { client_->Closed(); }

  // net::Socket:
  int Read(net::IOBuffer* buffer,
           int size,
           net::CompletionOnceCallback done) override {
    return client_->Read(buffer, size, std::move(done));
  }
  int Write(net::IOBuffer* buffer,
            int size,
            net::CompletionOnceCallback done,
            const net::NetworkTrafficAnnotationTag&) override {
    return client_->Write(buffer, size);
  }
  int SetReceiveBufferSize(int32_t) override { return net::OK; }
  int SetSendBufferSize(int32_t) override { return net::OK; }

  // net::StreamSocket:
  int Connect(net::CompletionOnceCallback) override { return net::OK; }
  void Disconnect() override {}
  bool IsConnected() const override { return true; }
  bool IsConnectedAndIdle() const override { return true; }
  int GetPeerAddress(net::IPEndPoint*) const override {
    return net::ERR_ADDRESS_INVALID;
  }
  int GetLocalAddress(net::IPEndPoint*) const override {
    return net::ERR_ADDRESS_INVALID;
  }
  const net::NetLogWithSource& NetLog() const override { return net_log_; }
  bool WasEverUsed() const override { return true; }
  net::NextProto GetNegotiatedProtocol() const override {
    return net::NextProto::kProtoUnknown;
  }
  bool GetSSLInfo(net::SSLInfo*) override { return false; }
  int64_t GetTotalReceivedBytes() const override { return 0; }
  void ApplySocketTag(const net::SocketTag&) override {}

 private:
  const scoped_refptr<Client> client_;
  const net::NetLogWithSource net_log_;
};

class FakeListener : public net::ServerSocket {
 public:
  // The next accept fails with `error`.
  void Fail(net::Error error) { Settle(error, nullptr); }

  void Connect(scoped_refptr<Client> client) {
    Settle(net::OK, std::make_unique<FakeStream>(std::move(client)));
  }

  // net::ServerSocket:
  int Listen(const net::IPEndPoint&, int, std::optional<bool>) override {
    return net::OK;
  }
  int GetLocalAddress(net::IPEndPoint*) const override {
    return net::ERR_ADDRESS_INVALID;
  }
  int Accept(std::unique_ptr<net::StreamSocket>* socket,
             net::CompletionOnceCallback done) override {
    EXPECT_FALSE(accepting_);
    if (backlog_.empty()) {
      into_ = socket;
      accepting_ = std::move(done);
      return net::ERR_IO_PENDING;
    }
    auto [result, stream] = std::move(backlog_.front());
    backlog_.pop_front();
    *socket = std::move(stream);
    return result;
  }

 private:
  void Settle(int result, std::unique_ptr<net::StreamSocket> stream) {
    if (!accepting_) {
      backlog_.emplace_back(result, std::move(stream));
      return;
    }
    *std::exchange(into_, nullptr) = std::move(stream);
    std::move(accepting_).Run(result);
  }

  std::deque<std::pair<int, std::unique_ptr<net::StreamSocket>>> backlog_;
  raw_ptr<std::unique_ptr<net::StreamSocket>> into_ = nullptr;
  net::CompletionOnceCallback accepting_;
};

class CommandServerTest : public testing::Test {
 protected:
  void SetUp() override { server_.Start(); }

  scoped_refptr<Client> Connect() {
    auto client = base::MakeRefCounted<Client>();
    listener_.Connect(client);
    task_environment_.RunUntilIdle();
    return client;
  }

  void Say(Client& client, std::string_view text) {
    client.Say(text);
    task_environment_.RunUntilIdle();
  }

  // Answers the oldest command still waiting.
  void Answer(std::string reply, TakeOver take_over = {}) {
    ASSERT_FALSE(waiting_.empty());
    ServerReply answer = std::move(waiting_.front());
    waiting_.pop_front();
    std::move(answer).Run(std::move(reply), std::move(take_over));
    task_environment_.RunUntilIdle();
  }

  base::test::SingleThreadTaskEnvironment task_environment_{
      base::test::TaskEnvironment::TimeSource::MOCK_TIME};
  FakeListener listener_;
  // The commands the server handed on, and their replies.
  std::vector<std::string> commands_;
  std::deque<ServerReply> waiting_;
  CommandServer server_{
      listener_, base::BindRepeating(
                     [](CommandServerTest* test, const std::string& line,
                        ServerReply reply) {
                       test->commands_.push_back(line);
                       test->waiting_.push_back(std::move(reply));
                     },
                     base::Unretained(this))};
};

TEST_F(CommandServerTest, AnswersARequestAndCloses) {
  scoped_refptr<Client> client = Connect();
  Say(*client, "{\"command\":");
  EXPECT_TRUE(commands_.empty());
  Say(*client, "\"a\"}\nmore");
  EXPECT_EQ(commands_, std::vector<std::string>{"{\"command\":\"a\"}"});
  EXPECT_FALSE(client->closed_);

  Answer("a reply longer than one write\n");
  EXPECT_EQ(client->heard_, "a reply longer than one write\n");
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, HandsOnAConnectionItsCommandKeeps) {
  scoped_refptr<Client> client = Connect();
  Say(*client, "keep\n");
  std::unique_ptr<net::StreamSocket> kept;
  std::string heard_before;
  Answer("a reply longer than one write\n",
         base::BindOnce(
             [](std::unique_ptr<net::StreamSocket>* kept,
                std::string* heard_before, scoped_refptr<Client> client,
                std::unique_ptr<net::StreamSocket> connection) {
               *heard_before = client->heard_;
               *kept = std::move(connection);
             },
             &kept, &heard_before, client));
  EXPECT_EQ(heard_before, "a reply longer than one write\n");
  ASSERT_TRUE(kept);

  // No time limit applies to it any more.
  task_environment_.FastForwardBy(CommandServer::kAnswerWithin);
  EXPECT_FALSE(client->closed_);
  kept.reset();
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, ASilentClientDoesNotHoldUpTheNext) {
  scoped_refptr<Client> silent = Connect();
  scoped_refptr<Client> waiting = Connect();
  Say(*waiting, "slow\n");
  scoped_refptr<Client> last = Connect();
  Say(*last, "quick\n");
  EXPECT_EQ(commands_, (std::vector<std::string>{"slow", "quick"}));
  EXPECT_FALSE(silent->closed_);
}

TEST_F(CommandServerTest, RefusesARequestThatDoesNotEndInTime) {
  scoped_refptr<Client> client = Connect();
  Say(*client, "half a li");
  task_environment_.FastForwardBy(CommandServer::kRequestWithin -
                                  base::Milliseconds(1));
  EXPECT_FALSE(client->closed_);
  task_environment_.FastForwardBy(base::Milliseconds(1));
  EXPECT_EQ(client->heard_,
            RefusedCommand(
                "a request is one line of JSON, and this one has not ended"));
  EXPECT_TRUE(client->closed_);
  EXPECT_TRUE(commands_.empty());
}

// A refusal still being written is the client's one reply.
TEST_F(CommandServerTest, DropsARequestThatEndsAfterItsRefusal) {
  scoped_refptr<Client> client = Connect();
  client->reads_replies_ = false;
  Say(*client, "half a li");
  task_environment_.FastForwardBy(CommandServer::kRequestWithin);
  Say(*client, "ne\n");
  EXPECT_TRUE(commands_.empty());
  EXPECT_FALSE(client->closed_);
}

TEST_F(CommandServerTest, RefusesARequestThatIsTooLong) {
  scoped_refptr<Client> client = Connect();
  Say(*client, std::string(CommandServer::kMaxRequestSize + 1, 'x'));
  EXPECT_EQ(client->heard_,
            RefusedCommand(
                "a request is one line of JSON, and this one has not ended"));
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, RefusesACommandThatIsNotAnsweredInTime) {
  scoped_refptr<Client> client = Connect();
  Say(*client, "slow\n");
  task_environment_.FastForwardBy(CommandServer::kAnswerWithin -
                                  base::Milliseconds(1));
  EXPECT_FALSE(client->closed_);
  task_environment_.FastForwardBy(base::Milliseconds(1));
  const std::string refusal = RefusedCommand(
      "the engine did not answer in time, and may still carry the command "
      "out");
  EXPECT_EQ(client->heard_, refusal);
  EXPECT_TRUE(client->closed_);

  // The answer comes after all, to nobody.
  Answer("late\n");
  EXPECT_EQ(client->heard_, refusal);
}

TEST_F(CommandServerTest, WaitsForTheUserHoweverLongTheyTake) {
  scoped_refptr<Client> client = Connect();
  Say(*client, "{\"type\":\"show_trial_card\",\"version\":1}\n");
  task_environment_.FastForwardBy(100 * CommandServer::kAnswerWithin);
  EXPECT_FALSE(client->closed_);
  Answer("a pick\n");
  EXPECT_EQ(client->heard_, "a pick\n");
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, ClosesOnAClientThatDoesNotReadItsReply) {
  scoped_refptr<Client> client = Connect();
  client->reads_replies_ = false;
  Say(*client, "ask\n");
  Answer("reply\n");
  EXPECT_FALSE(client->closed_);
  task_environment_.FastForwardBy(CommandServer::kReadReplyWithin);
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, ClosesOnAClientThatHungUp) {
  auto client = base::MakeRefCounted<Client>();
  client->hung_up_ = true;
  listener_.Connect(client);
  task_environment_.RunUntilIdle();
  EXPECT_TRUE(client->closed_);
}

TEST_F(CommandServerTest, AcceptsAgainAfterAFailedAccept) {
  listener_.Fail(net::ERR_INSUFFICIENT_RESOURCES);
  scoped_refptr<Client> client = Connect();
  Say(*client, "ask\n");
  EXPECT_TRUE(commands_.empty());
  task_environment_.FastForwardBy(CommandServer::kAcceptAgainAfter);
  EXPECT_EQ(commands_, std::vector<std::string>{"ask"});
}

TEST_F(CommandServerTest, KeepsClientsBeyondTheMostItServesWaiting) {
  std::vector<scoped_refptr<Client>> clients;
  for (size_t i = 0; i < CommandServer::kMaxConnections; ++i) {
    clients.push_back(Connect());
  }
  scoped_refptr<Client> next = Connect();
  Say(*next, "ask\n");
  EXPECT_TRUE(commands_.empty());

  Say(*clients.front(), "first\n");
  Answer("reply\n");
  EXPECT_TRUE(clients.front()->closed_);
  EXPECT_EQ(commands_, (std::vector<std::string>{"first", "ask"}));
}

}  // namespace
}  // namespace domicile
