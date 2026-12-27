#!/usr/bin/env python3
# Copyright 2026 Connor Prussin
# SPDX-License-Identifier: MIT
"""Packs the Hunspell dictionaries into the folder beside the engine.

    pack_dictionaries.py <zstd> <hunspell_dictionaries> <out>/dictionaries \
        <stamp> <depfile>

Every `.bdic` in the checkout, as `<name>.bdic.zst`, so a language Chrome lists
has its dictionary without listing each file here. The engine unpacks one the
first time its language is used (patch 0246).

Fails when there are none: the engine would check no spelling, and only its
log would say so.
"""

import concurrent.futures
import os
import pathlib
import shutil
import subprocess
import sys


def main(zstd, source, destination, stamp, depfile):
    dictionaries = sorted(pathlib.Path(source).glob("*.bdic"))
    if not dictionaries:
        sys.exit(f"no .bdic dictionaries in {source}")
    out = pathlib.Path(destination)
    # Whole, so a dictionary an older checkout had doesn't ship.
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    # GN gives the build's own as a bare `zstd`, which would run the system's.
    zstd = os.path.abspath(zstd)

    def pack(dictionary):
        subprocess.run([
            zstd, "-19", "--quiet", dictionary, "-o",
            out / f"{dictionary.name}.zst"
        ], check=True)

    with concurrent.futures.ThreadPoolExecutor() as pool:
        list(pool.map(pack, dictionaries))
    pathlib.Path(stamp).write_text(
        "".join(f"{dictionary.name}\n" for dictionary in dictionaries))
    # GN can't list the folder, so ninja learns from here when one changes.
    pathlib.Path(depfile).write_text(
        f"{stamp}: {' '.join(map(str, dictionaries))}\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
