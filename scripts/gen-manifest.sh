#!/bin/sh
# CashPro manifest 索引生成器（POSIX shell 版）
#
# 与 scripts/gen-manifest.js 输出完全一致的 manifest.json，
# 供服务器上没有 Node 时由定时任务直接调用。
#
# 用法:
#   ./scripts/gen-manifest.sh [数据根目录]
#   默认 /var/www/cashpro/data
#
# 产物 <数据根目录>/manifest.json

set -eu

ROOT="${1:-/var/www/cashpro/data}"
MORNING_DIR="$ROOT/morning"
EVENING_DIR="$ROOT/evening"
TARGET="$ROOT/manifest.json"
TMP="$TARGET.tmp"

# 列出目录下符合 YYYY-MM-DD-<kind>.json 的日期，新 → 旧
list_dates() {
  dir="$1"
  suffix="$2"
  [ -d "$dir" ] || return 0
  for f in "$dir"/*-"$suffix".json; do
    [ -f "$f" ] || continue
    name=$(basename "$f")
    date=${name%%-"$suffix".json}
    # 严格校验 YYYY-MM-DD
    case "$date" in
      [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) echo "$date" ;;
    esac
  done | sort -u -r
}

MORNING_DATES=$(list_dates "$MORNING_DIR" morning)
EVENING_DATES=$(list_dates "$EVENING_DIR" evening)

# 合并去重，倒序
ALL_DATES=$(printf '%s\n%s\n' "$MORNING_DATES" "$EVENING_DATES" | sed '/^$/d' | sort -u -r)

has_date() {
  printf '%s\n' "$1" | grep -qx "$2" 2>/dev/null
}

GENERATED_AT=$(date +%Y-%m-%dT%H:%M:%S%z | sed 's/\([+-][0-9][0-9]\)\([0-9][0-9]\)$/\1:\2/')

{
  echo '{'
  echo '  "version": 1,'
  printf '  "generatedAt": "%s",\n' "$GENERATED_AT"
  echo '  "dates": {'

  first=1
  count=0
  for date in $ALL_DATES; do
    m=false
    e=false
    has_date "$MORNING_DATES" "$date" && m=true
    has_date "$EVENING_DATES" "$date" && e=true

    [ $first -eq 1 ] || echo ','
    first=0
    printf '    "%s": { "morning": %s, "evening": %s }' "$date" "$m" "$e"
    count=$((count + 1))
  done

  echo ''
  echo '  }'
  echo '}'
} > "$TMP"

mv "$TMP" "$TARGET"

echo "[manifest] $TARGET"
echo "  日期 $count 个"
