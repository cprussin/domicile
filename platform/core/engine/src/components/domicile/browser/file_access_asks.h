// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_FILE_ACCESS_ASKS_H_
#define COMPONENTS_DOMICILE_BROWSER_FILE_ACCESS_ASKS_H_

#include <deque>
#include <optional>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "components/permissions/permission_uma_constants.h"
#include "url/origin.h"

namespace domicile {

// A page's requests for a file or folder that wait to be asked about.
//
// Content asks for reading and for writing one after the other in one task,
// and relies on whoever asks the user to make one question of them.
class FileAccessAsks {
 public:
  using Answered = base::OnceCallback<void(permissions::PermissionAction)>;

  struct Ask {
    Ask(url::Origin origin, base::FilePath path, bool write, Answered answered);
    Ask(Ask&&);
    Ask& operator=(Ask&&);
    ~Ask();

    // Gives every request that joined this ask `action`, in the order they
    // came.
    void Answer(permissions::PermissionAction action) &&;

    url::Origin origin;
    base::FilePath path;
    // Whether any of the requests is for writing.
    bool write;
    std::vector<Answered> answered;
  };

  FileAccessAsks();
  FileAccessAsks(const FileAccessAsks&) = delete;
  FileAccessAsks& operator=(const FileAccessAsks&) = delete;
  ~FileAccessAsks();

  // Joins the ask waiting for the same `origin` and `path`, or adds one.
  void Add(const url::Origin& origin,
           const base::FilePath& path,
           bool write,
           Answered answered);

  // The oldest waiting ask, which no longer waits, or nothing.
  std::optional<Ask> TakeNext();

 private:
  std::deque<Ask> waiting_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_FILE_ACCESS_ASKS_H_
