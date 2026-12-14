#!/bin/sh
set -e

# nginx first, data second.
# The README image pass costs two API calls per repo across the whole snapshot,
# which runs for minutes. Running it before nginx made the container refuse every
# connection until the run finished, and `set -e` meant a failed update left the
# site down permanently. The image already ships a snapshot in /app/public/data,
# so there is always something to serve.
nginx -g "daemon off;" &
NGINX_PID=$!

# Refresh in the background. The site is available immediately and picks up the
# new snapshot whenever the run lands.
( node scripts/update.js || echo "⚠️ Initial update failed at $(date -Iseconds)" ) &

# Periodic update loop
UPDATE_INTERVAL=${UPDATE_INTERVAL:-6h}
echo "🔄 Scheduled update every $UPDATE_INTERVAL"

while true; do
  sleep "$UPDATE_INTERVAL"
  echo "⏰ Running scheduled update at $(date -Iseconds)"
  node scripts/update.js || echo "⚠️ Update failed at $(date -Iseconds)"
done