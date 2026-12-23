#!/usr/bin/env python3
"""Run the repository-local Markdown terminology checker and retain diagnostics."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("audit", "enforce"), default="audit")
    parser.add_argument("--scope", choices=("full", "changed", "files"), default="full")
    parser.add_argument("--files", nargs="+", action="append", help="Pass all explicit files in one occurrence.")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--trusted-quote-install", type=Path, metavar="DIR",
                        help="Optional fixed installation selected by the trusted launcher, outside the repository.")
    args = parser.parse_args()
    if args.files and len(args.files) > 1:
        parser.error("use --files once with all paths")
    args.files = args.files[0] if args.files else []
    return args


def git_head(root: Path) -> str | None:
    result = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, text=True, capture_output=True, check=False)
    return result.stdout.strip() if result.returncode == 0 else None



def verified_quote(install: Path | None, root: Path, request: dict) -> dict | None:
    if install is None:
        return None
    try:
        if not install.is_absolute():
            return None
        script = (install / "skills/review-enforcer/scripts/check-consumer-quote.js").resolve(strict=True)
        if script.is_relative_to(root.resolve()) or not script.is_relative_to(install.resolve()):
            return None
        checked = subprocess.run(["node", str(script)], cwd=root, input=json.dumps(request), text=True,
                                 encoding="utf-8", capture_output=True, timeout=45, check=False)
        value = json.loads(checked.stdout) if checked.returncode == 0 else None
        if (isinstance(value, dict) and type(value.get("status")) is int and value["status"] in (0, 1, 2)
                and all(isinstance(value.get(k), str) for k in ("stdout", "stderr"))):
            return value
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
        pass
    return None


def main() -> int:
    args = parse_args()
    script = Path(__file__).resolve()
    root = script.parents[3]
    checker = script.with_name("check-markdown-whitelist-sudachi.py")
    command = [sys.executable, str(checker), "--list-unknown"]
    if args.scope == "changed":
        command.append("--changed")
    elif args.scope == "files":
        if not args.files:
            print("--files is required when --scope files is selected.", file=sys.stderr)
            return 2
        command.extend(["--files", *args.files])

    if args.files and args.scope != "files":
        print("--files is only allowed with --scope files.", file=sys.stderr)
        return 2
    try:
        output = args.output_dir.resolve()
        diagnostics_root = root / "tools" / "lint" / "artifacts"
        relative = output.relative_to(diagnostics_root)
        if not relative.parts or args.output_dir.is_symlink():
            raise ValueError("use a new directory inside tools/lint/artifacts/")
        output.mkdir(parents=True)
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Diagnostics output rejected: {error}", file=sys.stderr)
        return 2

    checked_head = None
    try:
        checked_head = git_head(root)
        if checked_head is None:
            raise OSError("Git HEAD could not be identified.")
        result = subprocess.run(
            command,
            cwd=root,
            text=True,
            encoding="utf-8",
            capture_output=True,
            env={**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"},
            check=False,
        )
    except (OSError, UnicodeError) as error:
        result = subprocess.CompletedProcess(command, 2, "", f"Checker could not run: {error}\n")

    original = result
    checked = None
    if args.trusted_quote_install and args.scope == "full" and result.returncode in (0, 1, 2):
        checked = verified_quote(args.trusted_quote_install, root, {
            "mode": "ci", "python": sys.executable, "baseline": {"status": result.returncode, "stdout": result.stdout, "stderr": result.stderr},
        })
        if checked is not None:
            result = subprocess.CompletedProcess(command, checked["status"], checked["stdout"], checked["stderr"])

    if result.returncode == 0:
        state = "pass"
    elif result.returncode == 1 and (checked is not None or "Markdown whitelist violations:" in result.stderr):
        state = "needs_user_review"
    else:
        state = "failed"

    summary = {
        "schema_version": 1,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "mode": args.mode,
        "scope": args.scope,
        "files": args.files,
        "repository": str(root),
        "head_sha": checked_head,
        "checker_exit_code": result.returncode,
        "state": state,
        "stdout": "stdout.log",
        "stderr": "stderr.log",
        "command": command,
    }
    try:
        if checked is not None:
            summary["quote_audit"] = checked["audit"]
            summary["ordinary_exit_code"] = original.returncode
            summary["effective_exit_code"] = result.returncode
            summary["checker_exit_code"] = original.returncode
            (output / "ordinary.stdout.log").write_text(original.stdout, encoding="utf-8")
            (output / "ordinary.stderr.log").write_text(original.stderr, encoding="utf-8")
        (output / "stdout.log").write_text(result.stdout, encoding="utf-8")
        (output / "stderr.log").write_text(result.stderr, encoding="utf-8")
        (output / "result.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (OSError, UnicodeError) as error:
        print(f"Could not save complete diagnostics: {error}", file=sys.stderr)
        return 2

    if result.stdout:
        print(result.stdout, end="")
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr)
    print(f"result={state}; diagnostics={output}")

    if state == "failed":
        return result.returncode or 2
    if args.mode == "enforce" and state == "needs_user_review":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
