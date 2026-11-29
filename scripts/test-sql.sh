#!/usr/bin/env bash
set -euo pipefail

if ! supabase status >/dev/null 2>&1; then
  printf '%s\n' 'Local Supabase is not running. Start it with `supabase start` before running SQL tests.' >&2
  exit 1
fi

supabase db reset --yes

db_url="$(supabase status -o env | sed -n 's/^DB_URL=//p')"
db_url="${db_url%\"}"
db_url="${db_url#\"}"
if [[ -z "$db_url" ]]; then
  printf '%s\n' 'Could not read DB_URL from `supabase status -o env`.' >&2
  exit 1
fi

for file in tests/*.sql; do
  psql "$db_url" -v ON_ERROR_STOP=1 -f "$file"
done
