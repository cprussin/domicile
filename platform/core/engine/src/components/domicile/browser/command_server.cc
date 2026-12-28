// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/command_server.h"

#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "components/domicile/browser/command_protocol.h"
#include "net/base/io_buffer.h"
#include "net/base/net_errors.h"
#include "net/traffic_annotation/network_traffic_annotation.h"

namespace domicile {
namespace {

constexpr int kReadBufferSize = 4 * 1024;

}  // namespace

// One client: its request is read, answered and replied to, in that order.
class CommandServer::Connection {
 public:
  // `close` destroys this.
  Connection(std::unique_ptr<net::StreamSocket> socket,
             AnswerRequest answer,
             base::OnceCallback<void(Connection*)> close)
      : socket_(std::move(socket)),
        answer_(std::move(answer)),
        close_(std::move(close)),
        read_buffer_(
            base::MakeRefCounted<net::IOBufferWithSize>(kReadBufferSize)) {
    deadline_.Start(FROM_HERE, kRequestWithin,
                    base::BindOnce(&Connection::RefuseUnendedRequest,
                                   base::Unretained(this)));
    // Posted, so a client that is already gone does not close this while the
    // server is still accepting it.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&Connection::Read, weak_factory_.GetWeakPtr()));
  }

  Connection(const Connection&) = delete;
  Connection& operator=(const Connection&) = delete;

  ~Connection() = default;

 private:
  void Read() {
    int result;
    do {
      result = socket_->Read(
          read_buffer_.get(), kReadBufferSize,
          base::BindOnce(&Connection::OnRead, base::Unretained(this)));
    } while (result != net::ERR_IO_PENDING && TakeIn(result));
  }

  void OnRead(int result) {
    if (TakeIn(result)) {
      Read();
    }
  }

  // Takes in one read's result. Returns whether to read on. When it does not,
  // this may be gone.
  bool TakeIn(int result) {
    if (reply_) {
      // Refused already, for taking too long.
      return false;
    }
    if (result <= 0) {
      // The peer closed or failed before sending a full line.
      Close();
      return false;
    }

    request_.append(read_buffer_->data(), static_cast<size_t>(result));

    const size_t newline = request_.find('\n');
    if (newline != std::string::npos) {
      // One request per connection: anything after the first newline is
      // dropped.
      Answer(request_.substr(0, newline));
      return false;
    }
    if (request_.size() > kMaxRequestSize) {
      RefuseUnendedRequest();
      return false;
    }
    return true;
  }

  void Answer(const std::string& line) {
    if (AwaitsTheUser(line)) {
      deadline_.Stop();
    } else {
      deadline_.Start(FROM_HERE, kAnswerWithin,
                      base::BindOnce(&Connection::RefuseUnansweredRequest,
                                     base::Unretained(this)));
    }
    // Posted, so the reply may come from any thread, and never from inside
    // this call.
    answer_.Run(line, base::BindPostTaskToCurrentDefault(base::BindOnce(
                          &Connection::Reply, weak_factory_.GetWeakPtr())));
  }

  void RefuseUnendedRequest() {
    Reply(RefusedCommand(
        "a request is one line of JSON, and this one has not ended"),
          TakeOver());
  }

  void RefuseUnansweredRequest() {
    LOG(ERROR) << "domicile: a command had no answer in "
               << kAnswerWithin.InSeconds() << "s";
    // An answer that comes now is dropped.
    weak_factory_.InvalidateWeakPtrs();
    Reply(RefusedCommand("the engine did not answer in time, and may still "
                         "carry the command out"),
          TakeOver());
  }

  void Reply(std::string line, TakeOver take_over) {
    CHECK(!reply_);
    take_over_ = std::move(take_over);
    deadline_.Start(
        FROM_HERE, kReadReplyWithin,
        base::BindOnce(&Connection::GiveUpOnReply, base::Unretained(this)));
    const size_t size = line.size();
    reply_ = base::MakeRefCounted<net::DrainableIOBuffer>(
        base::MakeRefCounted<net::StringIOBuffer>(std::move(line)), size);
    Write();
  }

  void Write() {
    int result;
    do {
      result = socket_->Write(
          reply_.get(), reply_->BytesRemaining(),
          base::BindOnce(&Connection::OnWrite, base::Unretained(this)),
          MISSING_TRAFFIC_ANNOTATION);
    } while (result != net::ERR_IO_PENDING && Wrote(result));
  }

  void OnWrite(int result) {
    if (Wrote(result)) {
      Write();
    }
  }

  // Takes in one write's result. Returns whether there is more to write. When
  // there is not, this is gone.
  bool Wrote(int result) {
    if (result < 0) {
      LOG(ERROR) << "domicile: could not answer a command: "
                 << net::ErrorToString(result);
      Close();
      return false;
    }
    reply_->DidConsume(result);
    if (reply_->BytesRemaining() == 0) {
      if (take_over_) {
        std::unique_ptr<net::StreamSocket> socket = std::move(socket_);
        TakeOver take_over = std::move(take_over_);
        Close();
        std::move(take_over).Run(std::move(socket));
      } else {
        Close();
      }
      return false;
    }
    return true;
  }

  void GiveUpOnReply() {
    LOG(ERROR) << "domicile: a command's client did not read its reply in "
               << kReadReplyWithin.InSeconds() << "s";
    Close();
  }

  // Closing ends the reply: the client reads until end of stream. Nothing may
  // touch `this` after.
  void Close() { std::move(close_).Run(this); }

  std::unique_ptr<net::StreamSocket> socket_;
  const AnswerRequest answer_;
  base::OnceCallback<void(Connection*)> close_;

  // The limit of the stage this is in.
  base::OneShotTimer deadline_;

  const scoped_refptr<net::IOBufferWithSize> read_buffer_;
  std::string request_;
  // Null until there is a reply to write.
  scoped_refptr<net::DrainableIOBuffer> reply_;
  // What has the connection once the reply is written, if anything.
  TakeOver take_over_;

  base::WeakPtrFactory<Connection> weak_factory_{this};
};

CommandServer::CommandServer(net::ServerSocket& listener, AnswerRequest answer)
    : listener_(listener), answer_(std::move(answer)) {}

CommandServer::~CommandServer() = default;

void CommandServer::Start() {
  Accept();
}

void CommandServer::Accept() {
  while (connections_.size() < kMaxConnections) {
    const int result = listener_->Accept(
        &accepted_,
        base::BindOnce(&CommandServer::OnAccept, base::Unretained(this)));
    if (result == net::ERR_IO_PENDING || !Accepted(result)) {
      return;
    }
  }
}

void CommandServer::OnAccept(int result) {
  if (Accepted(result)) {
    Accept();
  }
}

bool CommandServer::Accepted(int result) {
  if (result != net::OK) {
    // Later rather than now: an accept that fails at once would spin this
    // thread.
    if (!accept_failed_) {
      LOG(ERROR) << "domicile: the command socket could not accept a client: "
                 << net::ErrorToString(result) << ". Trying again every "
                 << kAcceptAgainAfter.InSeconds() << "s.";
    }
    accept_failed_ = true;
    accept_again_.Start(
        FROM_HERE, kAcceptAgainAfter,
        base::BindOnce(&CommandServer::Accept, base::Unretained(this)));
    return false;
  }
  accept_failed_ = false;
  connections_.insert(std::make_unique<Connection>(
      std::move(accepted_), answer_,
      base::BindOnce(&CommandServer::Close, base::Unretained(this))));
  return true;
}

void CommandServer::Close(Connection* connection) {
  // With every place taken, no accept is waiting.
  const bool was_full = connections_.size() == kMaxConnections;
  const auto found = connections_.find(connection);
  CHECK(found != connections_.end());
  connections_.erase(found);
  if (was_full) {
    Accept();
  }
}

}  // namespace domicile
