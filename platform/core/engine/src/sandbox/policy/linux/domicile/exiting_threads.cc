// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "sandbox/policy/linux/domicile/exiting_threads.h"

#include <dirent.h>
#include <fcntl.h>
#include <unistd.h>

#include <array>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/check.h"
#include "base/containers/span.h"
#include "base/files/file.h"
#include "base/files/scoped_file.h"
#include "base/posix/eintr_wrapper.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_split.h"

namespace sandbox::policy {
namespace {

// The kernel's PF_EXITING (include/linux/sched.h), in a stat line's flags.
constexpr unsigned kExiting = 0x4;

// The flags' place among the fields after the thread's name (proc(5)).
constexpr size_t kFlagsField = 6;

struct CloseDir {
  void operator()(DIR* dir) const { closedir(dir); }
};

// A thread with no stat line to read is gone.
bool IsExiting(int tasks_fd, const std::string& thread) {
  base::File file(base::ScopedFD(HANDLE_EINTR(
      openat(tasks_fd, (thread + "/stat").c_str(), O_RDONLY | O_CLOEXEC))));
  if (!file.IsValid()) {
    return true;
  }
  std::array<char, 1024> buffer;
  const std::optional<size_t> length =
      file.ReadAtCurrentPos(base::as_writable_byte_span(buffer));
  if (!length.has_value() || *length == 0) {
    return true;
  }
  const std::string_view line(buffer.data(), *length);
  // The name is in parentheses and may hold any character, these included.
  const size_t name_end = line.rfind(')');
  CHECK_NE(name_end, std::string_view::npos);
  const std::vector<std::string_view> fields =
      base::SplitStringPiece(line.substr(name_end + 1), " ",
                             base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY);
  CHECK_GT(fields.size(), kFlagsField);
  unsigned flags = 0;
  CHECK(base::StringToUint(fields[kFlagsField], &flags));
  return (flags & kExiting) != 0;
}

}  // namespace

bool OtherThreadsAreExiting(int proc_fd) {
  const int tasks_fd = HANDLE_EINTR(
      openat(proc_fd, "self/task", O_RDONLY | O_DIRECTORY | O_CLOEXEC));
  PCHECK(tasks_fd >= 0);
  const std::unique_ptr<DIR, CloseDir> tasks(fdopendir(tasks_fd));
  PCHECK(tasks);
  // Counted, rather than the caller's own skipped by its id: in a PID
  // namespace, /proc may name threads by other ids than their own.
  int running = 0;
  while (const dirent* task = readdir(tasks.get())) {
    const std::string name(task->d_name);
    if (name != "." && name != ".." && !IsExiting(tasks_fd, name)) {
      ++running;
    }
  }
  return running == 1;
}

}  // namespace sandbox::policy
