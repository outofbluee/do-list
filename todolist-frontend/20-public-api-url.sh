#!/bin/sh
set -eu

if [ "${PUBLIC_API_URL+x}" = x ]; then
    printf '%s\n' "$PUBLIC_API_URL" > /usr/share/nginx/html/do-list/api-url.txt
fi
