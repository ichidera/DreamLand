#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUTPUT=""
INCLUDES=()

usage() {
  cat <<'EOF'
Usage: scripts/archive-repository.sh [-o OUTPUT] [-i RELATIVE_PATH]...

-o, --output     ZIP path (relative paths are rooted at the repository)
-i, --include    Ignored file or directory to force into the archive (repeatable)
-h, --help       Show this help
EOF
}

while (($#)); do
  case "$1" in
    -o|--output)
      [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; exit 2; }
      OUTPUT="$2"
      shift 2
      ;;
    -i|--include)
      [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; exit 2; }
      INCLUDES+=("$2")
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if command -v git >/dev/null 2>&1; then
  :
else
  echo "Error: Git is required to apply .gitignore rules." >&2
  exit 1
fi

if [[ -z "$OUTPUT" ]]; then
  NAME="$(basename "$ROOT")"
  TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
  OUTPUT="$(dirname "$ROOT")/$NAME-$TIMESTAMP.zip"
elif [[ "$OUTPUT" != /* ]]; then
  OUTPUT="$ROOT/$OUTPUT"
fi
OUTPUT_DIR="$(dirname "$OUTPUT")"
OUTPUT_NAME="$(basename "$OUTPUT")"
mkdir -p "$OUTPUT_DIR"
OUTPUT="$(cd "$OUTPUT_DIR" && pwd -P)/$OUTPUT_NAME"

TMP="$(mktemp "${TMPDIR:-/tmp}/dreamland-files.XXXXXX")"
IGNORED="$(mktemp "${TMPDIR:-/tmp}/dreamland-ignored.XXXXXX")"
trap 'rm -f "$TMP" "$IGNORED"' EXIT

cd "$ROOT"
# Ask Git to evaluate the repository's current ignore rules for every file.
find . -type f -print | sed 's#^./##' > "$TMP.candidates"
git check-ignore --no-index --stdin < "$TMP.candidates" > "$IGNORED" 2>/dev/null || true

: > "$TMP"
while IFS= read -r REL; do
  [[ -n "$REL" ]] || continue
  [[ "$REL" == .git || "$REL" == .git/* ]] && continue
  FULL="$ROOT/$REL"
  [[ "$FULL" == "$OUTPUT" ]] && continue
  if grep -Fxq -- "$REL" "$IGNORED" 2>/dev/null; then
    continue
  fi
  printf '%s\n' "$REL" >> "$TMP"
done < "$TMP.candidates"
rm -f "$TMP.candidates"

# Explicitly included paths intentionally bypass ignore rules.
for INCLUDE in "${INCLUDES[@]}"; do
  if [[ "$INCLUDE" == /* ]]; then
    echo "Error: Additional include paths must be relative to the repository root: $INCLUDE" >&2
    exit 1
  fi

  SOURCE="$ROOT/$INCLUDE"
  if [[ ! -e "$SOURCE" ]]; then
    echo "Error: Additional include path does not exist: $INCLUDE" >&2
    exit 1
  fi
  SOURCE="$(cd "$(dirname "$SOURCE")" && pwd -P)/$(basename "$SOURCE")"
  if [[ "$SOURCE" != "$ROOT"/* ]]; then
    echo "Error: Additional include path escapes the repository root: $INCLUDE" >&2
    exit 1
  fi

  if [[ -d "$SOURCE" ]]; then
    while IFS= read -r ITEM; do
      ITEM_ABS="$(cd "$(dirname "$ITEM")" && pwd -P)/$(basename "$ITEM")"
      REL="${ITEM_ABS#"$ROOT"/}"
      if [[ "$REL" != .git && "$REL" != .git/* && "$ITEM_ABS" != "$OUTPUT" ]]; then
        printf '%s\n' "$REL" >> "$TMP"
      fi
    done < <(find "$SOURCE" -type f -print)
  else
    REL="${SOURCE#"$ROOT"/}"
    if [[ "$REL" != .git && "$REL" != .git/* && "$SOURCE" != "$OUTPUT" ]]; then
      printf '%s\n' "$REL" >> "$TMP"
    fi
  fi
done

sort -u "$TMP" -o "$TMP"
if zip -q "$OUTPUT" -@ < "$TMP"; then
  COUNT="$(wc -l < "$TMP" | tr -d ' ')"
  echo "Created archive: $OUTPUT"
  echo "Included $COUNT file(s)."
else
  echo "Error: Failed to create ZIP archive." >&2
  exit 1
fi
rm -f "$IGNORED"
