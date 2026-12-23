// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_line_socket.h"

#include <memory>
#include <string>
#include <string_view>
#include <utility>

#include "base/functional/bind.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/task/sequenced_task_runner.h"
#include "net/base/io_buffer.h"
#include "net/base/net_errors.h"
#include "net/socket/stream_socket.h"
#include "net/traffic_annotation/network_traffic_annotation.h"

namespace domicile {
namespace {

constexpr int kReadBufferSize = 16 * 1024;

// How many reads or writes finish at once before the thread's other work gets
// a turn.
constexpr int kRoundsBeforeYielding = 32;

}  // namespace

ElectronLineSocket::ElectronLineSocket(
    std::unique_ptr<net::StreamSocket> socket,
    Heard heard,
    base::OnceClosure ended,
    size_t most_waiting)
    : socket_(std::move(socket)),
      heard_(std::move(heard)),
      ended_(std::move(ended)),
      read_buffer_(
          base::MakeRefCounted<net::IOBufferWithSize>(kReadBufferSize)),
      most_waiting_(most_waiting),
      waiting_(most_waiting) {}

ElectronLineSocket::~ElectronLineSocket() = default;

void ElectronLineSocket::Start() {
  Read();
}

void ElectronLineSocket::Send(std::string line) {
  if (!waiting_.Push(std::move(line))) {
    LOG(ERROR) << "domicile: an Electron app stopped reading, and over "
               << most_waiting_
               << " bytes wait for it. Closing its connection, which ends it.";
    std::move(ended_).Run();
    return;
  }
  if (!writing_) {
    Write();
  }
}

void ElectronLineSocket::Read() {
  for (int round = 0; round < kRoundsBeforeYielding; ++round) {
    const int result = socket_->Read(
        read_buffer_.get(), kReadBufferSize,
        base::BindOnce(&ElectronLineSocket::OnRead,
                       weak_factory_.GetWeakPtr()));
    if (result == net::ERR_IO_PENDING || !TakeRead(result)) {
      return;
    }
  }
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(&ElectronLineSocket::Read, weak_factory_.GetWeakPtr()));
}

void ElectronLineSocket::OnRead(int result) {
  if (TakeRead(result)) {
    Read();
  }
}

bool ElectronLineSocket::TakeRead(int result) {
  if (result <= 0) {
    // The app's main process ended, or its socket failed.
    if (result < 0) {
      LOG(ERROR) << "domicile: lost an Electron app: "
                 << net::ErrorToString(result);
    } else {
      VLOG(1) << "domicile: an Electron app closed its connection";
    }
    std::move(ended_).Run();
    return false;
  }
  for (std::string& line : framer_.Take(std::string_view(
           read_buffer_->data(), static_cast<size_t>(result)))) {
    heard_.Run(std::move(line));
  }
  return true;
}

void ElectronLineSocket::Write() {
  writing_ = true;
  for (int round = 0; round < kRoundsBeforeYielding; ++round) {
    if (!line_) {
      if (waiting_.empty()) {
        writing_ = false;
        return;
      }
      std::string line = waiting_.Pop();
      const size_t size = line.size();
      line_ = base::MakeRefCounted<net::DrainableIOBuffer>(
          base::MakeRefCounted<net::StringIOBuffer>(std::move(line)), size);
    }
    const int result = socket_->Write(
        line_.get(), line_->BytesRemaining(),
        base::BindOnce(&ElectronLineSocket::OnWrite,
                       weak_factory_.GetWeakPtr()),
        MISSING_TRAFFIC_ANNOTATION);
    if (result == net::ERR_IO_PENDING || !TakeWritten(result)) {
      return;
    }
  }
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(&ElectronLineSocket::Write, weak_factory_.GetWeakPtr()));
}

void ElectronLineSocket::OnWrite(int result) {
  if (TakeWritten(result)) {
    Write();
  }
}

bool ElectronLineSocket::TakeWritten(int result) {
  if (result < 0) {
    LOG(ERROR) << "domicile: could not write to an Electron app: "
               << net::ErrorToString(result);
    std::move(ended_).Run();
    return false;
  }
  line_->DidConsume(result);
  if (line_->BytesRemaining() == 0) {
    line_ = nullptr;
  }
  return true;
}

}  // namespace domicile
