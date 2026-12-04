# Shared helpers for the scripts in this folder (sourced, not run).
# They run inside the Sparepartslk Docker image; see docs/operations/docker-hosting.md.
# sh has no local variables: helpers use names starting with _ so they never overwrite the caller's.

# Print a line with the Sri Lanka time in front, so Portainer's log reads like a diary.
log() {
  printf '%s  %s\n' "$(TZ=Asia/Colombo date '+%Y-%m-%d %H:%M:%S')" "$*"
}

# Stop with a plain-words message (on stderr, so it still shows inside "$(...)").
fail() {
  log "PROBLEM: $*" >&2
  exit 1
}

# Stop if any of the named settings is empty: need_env DATABASE_URL BACKUP_PASSPHRASE
need_env() {
  for _setting in "$@"; do
    eval "_value=\${$_setting:-}"
    [ -n "$_value" ] || fail "Setting $_setting is missing in the stack settings (Portainer → Stacks → this stack → Environment variables)."
  done
}

# Sri Lanka date and time, with seconds, for file names: 2026-11-22_023005. One "date" call, so the
# minute and the seconds always belong together (names then sort in the order they were made).
colombo_stamp() {
  TZ=Asia/Colombo date '+%Y-%m-%d_%H%M%S'
}

# True while the app container is running. Docker's network only knows the name "app" while that
# container runs, so this holds even when the app is slow, starting or not answering; the health
# check is a second way to see it.
app_is_running() {
  getent hosts app >/dev/null 2>&1 && return 0
  curl -fs --max-time 5 http://app:3000/api/health >/dev/null 2>&1
}

# Where the shared SQL lives in the image.
LIB=/usr/local/lib/sparepartslk

# Sets up rclone's "r2:" for this company's bucket, from the stack settings only (no config file).
# R2_ENDPOINT / R2_PROVIDER are for testing with another S3-compatible store.
use_r2() {
  need_env R2_BUCKET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY
  [ -n "${R2_ENDPOINT:-}" ] || need_env R2_ACCOUNT_ID
  export RCLONE_CONFIG_R2_TYPE=s3
  export RCLONE_CONFIG_R2_PROVIDER="${R2_PROVIDER:-Cloudflare}"
  export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
  export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_R2_ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID:-}.r2.cloudflarestorage.com}"
  export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
}

# Prints the name of the newest daily backup in R2, or nothing when there is none yet. Stops when R2
# can't be listed: wrong keys or no internet must never read as "there are no backups".
newest_daily() {
  _listing="$(rclone lsf --files-only "r2:$R2_BUCKET/daily/")" || {
    _code=$?
    # rclone's 3 = directory not found: nothing has been saved in daily/ yet.
    [ "$_code" -eq 3 ] || fail "Could not list the backups in R2 (check the R2 settings and the internet)."
    _listing=""
  }
  printf '%s\n' "$_listing" | grep '\.dump\.gpg$' | LC_ALL=C sort | tail -n 1
}

# Downloads a backup from R2 into folder $2: the file named in $1 (e.g. daily/x.dump.gpg), or the
# newest daily one when $1 is empty. Prints the local path.
fetch_backup() {
  _wanted="$1"
  _into="$2"
  if [ -z "$_wanted" ]; then
    _newest="$(newest_daily)" || exit 1
    [ -n "$_newest" ] || fail "There are no backups in R2 daily/ yet. Run backup-now first."
    _wanted="daily/$_newest"
  fi
  rclone copyto "r2:$R2_BUCKET/$_wanted" "$_into/$(basename "$_wanted")" \
    || fail "Could not download $_wanted from R2."
  printf '%s\n' "$_into/$(basename "$_wanted")"
}

# The counts people recognise, for the database at $1.
show_counts() {
  psql "$1" -X -A -t -F ' | ' -v ON_ERROR_STOP=1 -c "
    select 'customers ' || (select count(*) from customers),
           'parts ' || (select count(*) from parts),
           'invoices ' || (select count(*) from invoices),
           'payments ' || (select count(*) from payments),
           'newest invoice ' || coalesce(
             (select to_char(max(created_at) at time zone 'Asia/Colombo', 'YYYY-MM-DD HH24:MI')
              from invoices), 'none')"
}

# Every table in "public" of the database at $1 with its row count, one "table|count" line each,
# sorted (byte order, the same as dump_counts).
table_counts() {
  _tables="$(psql "$1" -X -A -t -v ON_ERROR_STOP=1 -c \
    "select tablename from pg_tables where schemaname = 'public'")" || return 1
  _lines=""
  for _t in $_tables; do
    _n="$(psql "$1" -X -A -t -v ON_ERROR_STOP=1 -c "select count(*) from public.\"$_t\"")" || return 1
    _lines="$_lines$_t|$_n
"
  done
  printf '%s' "$_lines" | LC_ALL=C sort
}

# The same "table|count" lines, read from a backup file (.dump) itself: the rows of every "public"
# table exactly as they were when the backup was made. A copy loaded from it must match these.
dump_counts() {
  pg_restore --data-only --schema=public -f - "$1" | awk '
    /^COPY public\./ { t = $2; sub(/^public\./, "", t); gsub(/"/, "", t); n = 0; inside = 1; next }
    inside && /^\\\.$/ { print t "|" n; inside = 0; next }
    inside { n++ }' | LC_ALL=C sort
}

# Tells the uptime monitor how a backup went: ping ok "<message>" / ping fail "<message>".
# Never fails the caller: a monitor that can't be reached is only logged.
ping() {
  case "$1" in
    ok) _url="${BACKUP_PING_URL:-}" ;;
    *) _url="${BACKUP_PING_FAIL_URL:-}" ;;
  esac
  [ -n "$_url" ] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null --data-urlencode "msg=$2" -G "$_url" \
    || log "(The uptime monitor could not be reached: $1 ping not sent.)"
  return 0
}
