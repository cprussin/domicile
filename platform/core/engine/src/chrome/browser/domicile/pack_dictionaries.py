#!/usr/bin/env python3
# Copyright 2026 Connor Prussin
# SPDX-License-Identifier: MIT
"""Packs the Hunspell dictionaries into the folder beside the engine.

    pack_dictionaries.py <zstd> <spellcheck_common.cc> \
        <hunspell_dictionaries> <out>/dictionaries <stamp> <depfile>

Every `.bdic` in the checkout, as `<name>.bdic.zst`. The engine unpacks one the
first time its language is used (patch 0246).

Fails when the checkout lacks a dictionary Chromium's tables name: Chrome would
download it, and the engine would leave that language unchecked, which only its
log would say.
"""

import concurrent.futures
import os
import pathlib
import re
import shutil
import subprocess
import sys


def table(tables, code, name):
    """The rows of `name`, a table of two strings each."""
    rows = re.search(rf"{name}\[\] = {{(.*?)^\s*}};", code, re.DOTALL | re.M)
    if not rows:
        sys.exit(f"no {name} in {tables}")
    return re.findall(r'^\s*{"([^"]+)", "([^"]+)"}', rows[1], re.M)


def named(tables):
    """The dictionaries spellcheck::GetVersionedFileName gives."""
    code = pathlib.Path(tables).read_text()
    languages = table(tables, code, "kSupportedSpellCheckerLanguages")
    versions = dict(table(tables, code, "kSpecialVersionString"))
    default = re.search(r'kDefaultVersionString\[\] = "([^"]+)"', code)
    if not default:
        sys.exit(f"no kDefaultVersionString in {tables}")
    return {
        f"{region}{versions.get(region, default[1])}.bdic"
        for _, region in languages
    }


def main(zstd, tables, source, destination, stamp, depfile):
    dictionaries = sorted(pathlib.Path(source).glob("*.bdic"))
    missing = named(tables) - {dictionary.name for dictionary in dictionaries}
    if missing:
        sys.exit(f"{source} has no {', '.join(sorted(missing))}, "
                 f"which {tables} names")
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
