// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "sandbox/policy/linux/domicile/exiting_threads.h"

#include <fcntl.h>

#include <string>

#include "base/check.h"
#include "base/files/scoped_file.h"
#include "base/posix/eintr_wrapper.h"
#include "base/process/process.h"
#include "base/synchronization/waitable_event.h"
#include "base/test/multiprocess_test.h"
#include "base/test/test_timeouts.h"
#include "base/threading/simple_thread.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "testing/multiprocess_func_list.h"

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

// Each case runs in a child, since the test runner has threads of its own.
class OtherThreadsAreExitingTest : public base::MultiProcessTest {
 protected:
  int Run(const std::string& child) {
    int exit_code = -1;
    base::Process process = SpawnChild(child);
    CHECK(process.IsValid());
    EXPECT_TRUE(base::WaitForMultiprocessTestChildExit(
        process, TestTimeouts::action_timeout(), &exit_code));
    return exit_code;
  }
};

MULTIPROCESS_TEST_MAIN(NoOtherThreads) {
  return OtherThreadsAreExiting(OpenProc().get()) ? 0 : 1;
}

MULTIPROCESS_TEST_MAIN(ARunningThread) {
  RunningThread thread;
  thread.Start();
  thread.WaitUntilStarted();
  const bool exiting = OtherThreadsAreExiting(OpenProc().get());
  thread.Stop();
  return exiting ? 1 : 0;
}

// A few in every thousand joined threads are still listed at this point.
MULTIPROCESS_TEST_MAIN(JoinedThreads) {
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

TEST_F(OtherThreadsAreExitingTest, IsTrueWithNoOtherThreads) {
  EXPECT_EQ(0, Run("NoOtherThreads"));
}

TEST_F(OtherThreadsAreExitingTest, IsFalseWhileAThreadRuns) {
  EXPECT_EQ(0, Run("ARunningThread"));
}

TEST_F(OtherThreadsAreExitingTest, IsTrueOnceThreadsAreJoined) {
  EXPECT_EQ(0, Run("JoinedThreads"));
}

}  // namespace
}  // namespace sandbox::policy
