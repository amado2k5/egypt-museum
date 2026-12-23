#!/bin/sh
# The UN Digital Library's file links redirect through /nanna/; plain curl follows them where urllib does not.
# robots.txt asks for a 5-second crawl delay, which is kept.
cd "$EGYPT_RAW" || exit 1
python3 -c "
import json
for s,i,u,p,l in json.load(open('scripts/countries/'+__import__('os').environ.get('UN_LIST','egypt-r3-files.json'))):
    if 'digitallibrary.un.org' in u: print(u, p)
" | while read url path; do
  [ -s "$path" ] && { echo "kept $path"; continue; }
  mkdir -p "$(dirname "$path")"
  if curl -sfL -m 120 -A "islam.museum research" -o "$path" "$url" && head -c 4 "$path" | grep -q "%PDF"; then echo "saved $path"; else rm -f "$path"; echo "ERROR $path"; fi
  sleep 5
done
