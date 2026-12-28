// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/spelling_dictionary.h"

#include <stdint.h>

#include <optional>
#include <string>
#include <vector>

#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/files/important_file_writer.h"
#include "base/logging.h"
#include "third_party/zstd/src/lib/zstd.h"

namespace domicile {

bool UnpackSpellingDictionary(const base::FilePath& packed,
                              const base::FilePath& dictionary) {
  const std::optional<std::vector<uint8_t>> frame =
      base::ReadFileToBytes(packed);
  if (!frame) {
    PLOG(ERROR) << "domicile: can't read the spelling dictionary " << packed;
    return false;
  }

  const unsigned long long size =
      ZSTD_getFrameContentSize(frame->data(), frame->size());
  if (size == ZSTD_CONTENTSIZE_UNKNOWN || size == ZSTD_CONTENTSIZE_ERROR) {
    LOG(ERROR) << "domicile: the spelling dictionary " << packed
               << " is not a zstd frame that says its size.";
    return false;
  }

  std::string words(size, '\0');
  const size_t unpacked = ZSTD_decompress(words.data(), words.size(),
                                          frame->data(), frame->size());
  if (ZSTD_isError(unpacked) || unpacked != words.size()) {
    LOG(ERROR) << "domicile: the spelling dictionary " << packed
               << " is damaged.";
    return false;
  }

  // Atomic, as profiles that start together unpack the same dictionary.
  if (!base::ImportantFileWriter::WriteFileAtomically(dictionary, words)) {
    LOG(ERROR) << "domicile: can't write the spelling dictionary "
               << dictionary;
    return false;
  }
  return true;
}

}  // namespace domicile
