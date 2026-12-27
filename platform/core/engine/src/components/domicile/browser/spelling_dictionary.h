// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SPELLING_DICTIONARY_H_
#define COMPONENTS_DOMICILE_BROWSER_SPELLING_DICTIONARY_H_

namespace base {
class FilePath;
}

namespace domicile {

// Unpacks a spelling dictionary that ships with the engine: `packed`, one zstd
// frame, becomes `dictionary`, replacing whatever is there. Renderers map a
// dictionary's file, so it can't be read compressed.
//
// False, with the reason logged and `dictionary` as it was, when `packed` is
// missing or damaged, or `dictionary` can't be written. Blocks.
[[nodiscard]] bool UnpackSpellingDictionary(const base::FilePath& packed,
                                            const base::FilePath& dictionary);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SPELLING_DICTIONARY_H_
