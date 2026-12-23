// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef SANDBOX_POLICY_LINUX_DOMICILE_EXITING_THREADS_H_
#define SANDBOX_POLICY_LINUX_DOMICILE_EXITING_THREADS_H_

namespace sandbox::policy {

// Whether every thread of this process but the caller's is exiting or gone.
//
// The kernel wakes a thread's joiner before it drops the thread from
// /proc/self/task, but marks it as exiting before either. So a thread already
// joined is told from one still running, such as a graphics driver's.
//
// `proc_fd` is an open directory descriptor of /proc.
bool OtherThreadsAreExiting(int proc_fd);

}  // namespace sandbox::policy

#endif  // SANDBOX_POLICY_LINUX_DOMICILE_EXITING_THREADS_H_
