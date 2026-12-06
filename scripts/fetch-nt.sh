#!/usr/bin/env bash
# Fetch every NT chapter not already in public/data/. Safe to re-run: skips
# finished chapters, and per-verse HTML is cached in raw/ so retries resume.
cd "$(dirname "$0")/.."
BOOKS="john:21 matthew:28 mark:16 luke:24 acts:28 romans:16 1_corinthians:16 2_corinthians:13
galatians:6 ephesians:6 philippians:4 colossians:4 1_thessalonians:5 2_thessalonians:3
1_timothy:6 2_timothy:4 titus:3 philemon:1 hebrews:13 james:5 1_peter:5 2_peter:3
1_john:5 2_john:1 3_john:1 jude:1 revelation:22"
for entry in $BOOKS; do
  book=${entry%%:*}; n=${entry##*:}
  for ((c=1; c<=n; c++)); do
    [ -f "public/data/$book-$c.json" ] && continue
    for attempt in 1 2 3; do
      out=$(npx tsx scripts/fetch-chapter.ts "$book" "$c" 2>&1)
      if echo "$out" | grep -q "^Built"; then
        echo "$book $c: $(echo "$out" | grep -oE 'Built [0-9]+ verses')"; break
      fi
      echo "$book $c: attempt $attempt failed — $(echo "$out" | grep -m1 -oE '[A-Za-z]*Error[^)]*' )"; sleep 30
    done
  done
done
echo DONE
