// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "sandbox/policy/linux/domicile/exiting_threads.h"

#include <fcntl.h>
#include <sys/wait.h>
#include <unistd.h>

#include "base/check.h"
#include "base/files/scoped_file.h"
#include "base/posix/eintr_wrapper.h"
#include "base/synchronization/waitable_event.h"
#include "base/threading/simple_thread.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace sandbox::policy {
namespace {

base::ScopedFD OpenProc() {
  return base::ScopedFD(
      HANDLE_EINTR(open("/proc", O_RDONLY | O_DIRECTORY | O_CLOEXEC)));
}

// Runs until told to stop, as a driver's own thread does.
class RunningThread : public base::SimpleThread {
 public:
  RunningThread() : base::SimpleThread("running") {}

  void Run() override {
    started_.Signal();
    stop_.Wait();
  }

  void WaitUntilStarted() { started_.Wait(); }

  void Stop() {
    stop_.Signal();
    Join();
  }

 private:
  base::WaitableEvent started_;
  base::WaitableEvent stop_;
};

// Each case runs in a forked child: only the forking thread is copied, and
// the runner's own threads (Mojo's IO thread among them) are left behind.
int InFork(int (*body)()) {
  const pid_t child = fork();
  PCHECK(child >= 0);
  if (child == 0) {
    _exit(body());
  }
  int status = 0;
  PCHECK(HANDLE_EINTR(waitpid(child, &status, 0)) == child);
  CHECK(WIFEXITED(status));
  return WEXITSTATUS(status);
}

int NoOtherThreads() {
  return OtherThreadsAreExiting(OpenProc().get()) ? 0 : 1;
}

int ARunningThread() {
  RunningThread thread;
  thread.Start();
  thread.WaitUntilStarted();
  const bool exiting = OtherThreadsAreExiting(OpenProc().get());
  thread.Stop();
  return exiting ? 1 : 0;
}

// A few in every thousand joined threads are still listed at this point.
int JoinedThreads() {
  const base::ScopedFD proc = OpenProc();
  for (int i = 0; i < 5000; ++i) {
    RunningThread thread;
    thread.Start();
    thread.WaitUntilStarted();
    thread.Stop();
    if (!OtherThreadsAreExiting(proc.get())) {
      return 1;
    }
  }
  return 0;
}

TEST(OtherThreadsAreExitingTest, IsTrueWithNoOtherThreads) {
  EXPECT_EQ(0, InFork(NoOtherThreads));
}

TEST(OtherThreadsAreExitingTest, IsFalseWhileAThreadRuns) {
  EXPECT_EQ(0, InFork(ARunningThread));
}

TEST(OtherThreadsAreExitingTest, IsTrueOnceThreadsAreJoined) {
  EXPECT_EQ(0, InFork(JoinedThreads));
}

}  // namespace
}  // namespace sandbox::policy
