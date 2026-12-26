# Writes a Chrome profile with two months of made-up browsing, for the scene
# that imports it: `history.py <config home>`. The same visits every time,
# counted back from today.

import json
import random
import sqlite3
import sys
import time
from pathlib import Path

PAGES = [
    ("https://en.wikipedia.org/wiki/Lisbon", "Lisbon - Wikipedia"),
    ("https://en.wikipedia.org/wiki/Sintra", "Sintra - Wikipedia"),
    ("https://en.wikipedia.org/wiki/Wayland_(protocol)", "Wayland (protocol) - Wikipedia"),
    ("https://en.wikipedia.org/wiki/Big_Buck_Bunny", "Big Buck Bunny - Wikipedia"),
    ("https://github.com/cprussin/domicile", "cprussin/domicile: A desktop made of web pages"),
    ("https://github.com/cprussin/domicile/issues", "Issues · cprussin/domicile"),
    ("https://domicile-desktop.com/", "Domicile"),
    ("https://domicile-desktop.com/docs/use/first-steps", "First steps - Domicile"),
    ("https://developer.mozilla.org/en-US/docs/Web/CSS/grid", "grid - CSS | MDN"),
    ("https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API", "View Transition API - Web APIs | MDN"),
    ("https://react.dev/learn", "Quick Start – React"),
    ("https://react.dev/reference/react/useMemo", "useMemo – React"),
    ("https://www.blender.org/download/", "Download — Blender"),
    ("https://docs.blender.org/manual/en/latest/animation/index.html", "Animation & Rigging - Blender Manual"),
    ("https://supertuxkart.net/Main_Page", "SuperTuxKart"),
    ("https://commons.wikimedia.org/wiki/Category:Trams_in_Lisbon", "Category:Trams in Lisbon - Wikimedia Commons"),
    ("https://www.openstreetmap.org/", "OpenStreetMap"),
    ("https://www.gutenberg.org/ebooks/1342", "Pride and Prejudice by Jane Austen | Project Gutenberg"),
]
SCHEMA = """
    CREATE TABLE urls (id INTEGER PRIMARY KEY AUTOINCREMENT, url LONGVARCHAR,
        title LONGVARCHAR, hidden INTEGER DEFAULT 0 NOT NULL);
    CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, url INTEGER NOT NULL,
        visit_time INTEGER NOT NULL, transition INTEGER DEFAULT 0 NOT NULL);
    CREATE INDEX visits_time_index ON visits (visit_time);"""
# Chrome counts microseconds from 1601.
EPOCH_FROM_1601 = 11_644_473_600
# A typed address that led nowhere else.
TYPED = 0x3000_0000 | 1
DAYS = 60

browser = Path(sys.argv[1]) / "google-chrome"
(browser / "Default").mkdir(parents=True)
(browser / "Local State").write_text(
    json.dumps({"profile": {"info_cache": {"Default": {"name": "Personal"}}}})
)
chance = random.Random(14)
now = time.time()
database = sqlite3.connect(browser / "Default" / "History")
database.executescript(SCHEMA)
database.executemany("INSERT INTO urls (url, title) VALUES (?, ?)", PAGES)
# A few days without browsing, so the calendar has days to tell apart.
for day in (day for day in range(DAYS) if day == 0 or chance.random() < 0.8):
    for _ in range(chance.randint(4, 14)):
        at = now - day * 86400 - chance.randint(60, 8 * 3600)
        database.execute(
            "INSERT INTO visits (url, visit_time, transition) VALUES (?, ?, ?)",
            (chance.randint(1, len(PAGES)), int((at + EPOCH_FROM_1601) * 1e6), TYPED),
        )
database.commit()
database.close()
