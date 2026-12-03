#!/usr/bin/env bash
set -euo pipefail

if command -v psql >/dev/null 2>&1; then
  use_host_psql=true
else
  use_host_psql=false
  if [[ "$(docker inspect --format '{{.State.Running}}' supabase_db_abang-cebu-ai 2>/dev/null)" != true ]]; then
    printf '%s\n' 'Host psql is unavailable and Docker container supabase_db_abang-cebu-ai is not running or accessible.' >&2
    exit 1
  fi
fi

if ! supabase status >/dev/null 2>&1; then
  printf '%s\n' 'Local Supabase is not running. Start it with `supabase start` before running SQL tests.' >&2
  exit 1
fi

supabase db reset --local --yes

if [[ "$use_host_psql" == true ]]; then
  db_url="$(supabase status -o env | sed -n 's/^DB_URL=//p')"
  db_url="${db_url%\"}"
  db_url="${db_url#\"}"
  if [[ -z "$db_url" ]]; then
    printf '%s\n' 'Could not read DB_URL from `supabase status -o env`.' >&2
    exit 1
  fi
fi

failed=0
for file in tests/*.sql; do
  printf 'Running %s\n' "$file"
  if ! {
    if [[ "$use_host_psql" == true ]]; then
      psql "$db_url" -v ON_ERROR_STOP=1 -f "$file"
    else
      docker exec -i supabase_db_abang-cebu-ai psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$file"
    fi
  }; then
    printf 'Failed %s\n' "$file" >&2
    failed=1
  fi
done
exit "$failed"
