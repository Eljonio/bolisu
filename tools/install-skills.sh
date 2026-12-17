#!/bin/sh
# Installs the third-party skills we use, at the commits we read. Usage: tools/install-skills.sh
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
while read -r repo commit path; do
  dir="$tmp/$(echo "$repo" | tr / _)"
  if [ ! -d "$dir" ]; then
    git init -q "$dir"
    git -C "$dir" fetch -q --depth 1 "https://github.com/$repo" "$commit"
    git -C "$dir" checkout -q FETCH_HEAD
  fi
  rm -rf ".claude/skills/$(basename "$path")"
  cp -R "$dir/$path" ".claude/skills/$(basename "$path")"
done <tools/skills.txt
