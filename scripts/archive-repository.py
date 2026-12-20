#!/usr/bin/env python3
"""Create a ZIP archive containing repository files, honoring .gitignore."""

from __future__ import annotations

import argparse
import subprocess
import sys
import zipfile
from datetime import datetime
from pathlib import Path


def repository_root() -> Path:
    return Path(__file__).resolve().parent.parent


def is_within(path: Path, root: Path) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def git_paths(root: Path) -> list[tuple[str, Path]]:
    candidates: list[tuple[str, Path]] = []
    for source in root.rglob("*"):
        if not source.is_file():
            continue
        resolved = source.resolve()
        relative = resolved.relative_to(root).as_posix()
        if relative == ".git" or relative.startswith(".git/"):
            continue
        candidates.append((relative, resolved))

    if not candidates:
        return []

    stdin = b"\0".join(relative.encode("utf-8", errors="surrogateescape") for relative, _ in candidates) + b"\0"
    result = subprocess.run(
        ["git", "-C", str(root), "check-ignore", "--no-index", "-z", "--stdin"],
        input=stdin,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if result.returncode > 1:
        error = result.stderr.decode("utf-8", errors="replace").strip()
        raise subprocess.CalledProcessError(result.returncode, "git check-ignore", stderr=error)

    ignored = set()
    for raw in result.stdout.split(b"\0"):
        if raw:
            ignored.add(raw.decode("utf-8", errors="surrogateescape"))

    return [(relative, source) for relative, source in candidates if relative not in ignored]


def additional_paths(root: Path, additions: list[str]) -> dict[str, Path]:
    found: dict[str, Path] = {}
    for addition in additions:
        candidate = (root / addition).resolve()
        if not is_within(candidate, root):
            raise ValueError(f"Additional include path escapes the repository root: {addition}")
        if not candidate.exists():
            raise FileNotFoundError(f"Additional include path does not exist: {addition}")

        sources = candidate.rglob("*") if candidate.is_dir() else [candidate]
        for source in sources:
            if not source.is_file():
                continue
            resolved = source.resolve()
            if not is_within(resolved, root):
                continue
            relative = resolved.relative_to(root).as_posix()
            if relative != ".git" and not relative.startswith(".git/"):
                found[relative] = resolved
    return found


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Archive a Git repository while excluding ignored files.")
    parser.add_argument("-o", "--output", help="Output ZIP path; relative paths are rooted at the repository")
    parser.add_argument("-i", "--include", action="append", default=[], help="Repository-relative ignored path to force into the archive (repeatable)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    root = repository_root()

    if args.output:
        output = Path(args.output)
        if not output.is_absolute():
            output = root / output
        output = output.resolve()
    else:
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        output = root.parent / f"{root.name}-{timestamp}.zip"

    output.parent.mkdir(parents=True, exist_ok=True)

    try:
        files = dict(git_paths(root))
        extras = additional_paths(root, args.include)
        files.update(extras)
        files = {relative: source for relative, source in files.items() if source.resolve() != output}
    except (FileNotFoundError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    try:
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for relative in sorted(files):
                archive.write(files[relative], arcname=relative)
    except OSError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    print(f"Created archive: {output}")
    print(f"Included {len(files)} file(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
