#!/usr/bin/env python3
"""Counts what people complain about in 1-3 star App Store reviews of Splitwise.

Reads Apple's public review feed and prints Markdown. Usage: tools/pain_mining.py > table.md
"""
import json
import re
import urllib.request
from collections import Counter

APP = 458023433
COUNTRIES = ["us", "gb", "ca", "in", "au", "de"]
RECENT = "2026-01-01"
THEMES = {
    "Daily limit on new expenses": r"\b(limit\w*|begrenz\w*|beschränk\w*)\b|(per|a|pro|am) (day|tag)\b|\bdaily\b",
    "Price or subscription": r"subscri|paywall|greed|money grab|\bpremium\b|expensive|\babo\b|pay (for|to)|paid version|\bpro\b(?! tag)",
    "Forced wait before saving": r"\bsec(ond)?s?\b|sekunden|timer|countdown|\bwait(ing)?\b|warten",
    "Advertising": r"\bads?\b|advert|werbung",
    "Sign-in and account trouble": r"log ?in|sign ?(in|up)|password|verification|passwort|anmeld",
    "Wrong or confusing balances": r"inaccurate|incorrect|wrong|confus|doesn.t add up|miscalculat|falsch|unübersichtlich",
    "Currencies": r"currenc|exchange rate|währung",
    "Receipts and splitting by item": r"receipt|\bscan|itemi[sz]|beleg|quittung",
}


def reviews(country: str):
    for page in range(1, 11):
        url = f"https://itunes.apple.com/{country}/rss/customerreviews/page={page}/id={APP}/sortby=mostrecent/json"
        with urllib.request.urlopen(url, timeout=20) as response:
            entries = json.load(response)["feed"].get("entry", [])
        for entry in entries if isinstance(entries, list) else [entries]:
            if "im:rating" in entry:
                yield entry["id"]["label"], {
                    "stars": int(entry["im:rating"]["label"]),
                    "date": entry["updated"]["label"][:10],
                    "text": f'{entry["title"]["label"]}. {entry["content"]["label"]}',
                }


def table(rows: list[dict]) -> None:
    hits = Counter(t for r in rows for t, p in THEMES.items() if re.search(p, r["text"], re.I))
    print("| Theme | Reviews | Share |\n| --- | ---: | ---: |")
    for theme, count in hits.most_common():
        print(f"| {theme} | {count} | {count / len(rows):.0%} |")


if __name__ == "__main__":
    found = dict(pair for country in COUNTRIES for pair in reviews(country))
    low = [r for r in found.values() if r["stars"] <= 3]
    recent = [r for r in low if r["date"] >= RECENT]
    print(f"Reviews read: {len(found)}. With 1-3 stars: {len(low)}, of them since {RECENT}: {len(recent)}.\n")
    print("All 1-3 star reviews:\n")
    table(low)
    print(f"\nSince {RECENT}:\n")
    table(recent)
