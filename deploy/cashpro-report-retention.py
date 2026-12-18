#!/usr/bin/env python3
"""Archive CashPro reports that are outside the public history window.

Retention goal (aligned with the frontend):

* "Today" (Asia/Shanghai) is always kept online, even when today's report is
  single-sided (only morning or only evening).
* History samples are counted by *complete* history days: dates strictly
  before today where both the morning and the evening file exist. The newest
  ``--retain`` (default 5) complete history days stay online, together with
  every report dated inside that window (including single-sided ones), because
  single-sided evenings can still feed the events timeline.
* Only reports older than the oldest retained complete history day are
  archived. When there are not yet ``--retain`` complete days, nothing is
  archived (the window is not full yet).
* The manifest is rewritten atomically from what remains online. A batch is
  moved into its own timestamped directory under ``--archive-dir``; if the move
  fails midway the already-moved files are put back before re-raising.
* ``--restore <batch-dir>`` moves a batch back online and refreshes the
  manifest; ``--dry-run`` prints the plan without touching anything.

Nothing here talks to the network or a live server: run it against a copy.
"""

import argparse
from contextlib import contextmanager
from datetime import date, datetime
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo

try:  # Linux (production): process-safe advisory lock on the archive dir
    import fcntl
except ImportError:  # pragma: no cover - tests on Windows take the no-op branch
    fcntl = None


KINDS = ("morning", "evening")
REPORT_NAME = re.compile(r"([0-9]{4}-[0-9]{2}-[0-9]{2})-(morning|evening)\.json")
TZ = ZoneInfo("Asia/Shanghai")
DEFAULT_RETAIN = 5
BATCH_NAME = "reports-%Y%m%dT%H%M%S-%f"


def today_shanghai():
    return datetime.now(TZ).date().isoformat()


def scan_reports(data_dir):
    """date -> {kind: Path} for regular, non-symlink report files."""
    reports = {}
    for kind in KINDS:
        folder = data_dir / kind
        if not folder.is_dir():
            continue
        for path in folder.iterdir():
            match = REPORT_NAME.fullmatch(path.name)
            if not match or match[2] != kind or path.is_symlink() or not path.is_file():
                continue
            try:
                report_date = date.fromisoformat(match[1]).isoformat()
            except ValueError:
                continue
            reports.setdefault(report_date, {})[kind] = path
    return reports


def is_complete(flags):
    return all(kind in flags for kind in KINDS)


def plan_expired(reports, today, retain=DEFAULT_RETAIN):
    """Return (expired_dates, kept_history_dates) without touching files."""
    if retain < 0:
        raise ValueError("retain must be >= 0")
    history_days = sorted(
        (day for day, files in reports.items() if day < today and is_complete(files)),
        reverse=True,
    )
    kept_history = history_days[:retain]
    if not kept_history:
        return [], []
    cutoff = kept_history[-1]
    expired = sorted(
        day for day in reports
        if day != today and day < cutoff and day not in kept_history
    )
    return expired, kept_history


def build_manifest(reports):
    return {
        "version": 1,
        "generatedAt": datetime.now(TZ).isoformat(timespec="seconds"),
        "dates": {
            day: {kind: kind in reports[day] for kind in KINDS}
            for day in sorted(reports, reverse=True)
        },
    }


def write_manifest(data_dir, reports):
    manifest = build_manifest(reports)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=data_dir, delete=False) as handle:
        temp_path = Path(handle.name)
        try:
            json.dump(manifest, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
            handle.close()
            temp_path.chmod(0o644)
            temp_path.replace(data_dir / "manifest.json")
        finally:
            temp_path.unlink(missing_ok=True)


def archive(data_dir, archive_dir, today=None, retain=DEFAULT_RETAIN, dry_run=False):
    """Archive reports outside the window. Returns a result summary dict."""
    data_dir = Path(data_dir)
    archive_dir = Path(archive_dir)
    today = today or today_shanghai()
    reports = scan_reports(data_dir)
    expired, kept_history = plan_expired(reports, today, retain)
    result = {
        "today": today,
        "retain": retain,
        "keptHistory": kept_history,
        "archivedDates": expired,
        "archived": 0,
        "batch": None,
    }
    if dry_run:
        result["archived"] = sum(len(reports[day]) for day in expired)
        return result

    archive_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    with _locked(archive_dir / ".lock"):
        # Re-scan under the lock so a concurrent upload is not missed.
        reports = scan_reports(data_dir)
        expired, kept_history = plan_expired(reports, today, retain)
        result["keptHistory"] = kept_history
        result["archivedDates"] = expired

        moved = []
        batch = None
        if expired:
            batch = Path(archive_dir) / datetime.now(TZ).strftime(BATCH_NAME)
            batch.mkdir(mode=0o700, parents=False, exist_ok=False)
            try:
                for day in expired:
                    for path in reports[day].values():
                        target = batch / path.name
                        _move(path, target)
                        moved.append((path, target))
            except Exception:
                # Roll back partial move so the online set stays consistent.
                for original, target in reversed(moved):
                    if target.exists() and not original.exists():
                        _move(target, original)
                raise
            result["archived"] = len(moved)
            result["batch"] = str(batch)
        # Always refresh manifest from what is actually online now.
        write_manifest(data_dir, scan_reports(data_dir))
        result["remaining"] = len(scan_reports(data_dir))
        return result


def restore(data_dir, batch_dir):
    """Move a batch directory back online and refresh the manifest."""
    data_dir = Path(data_dir)
    batch_dir = Path(batch_dir)
    if not batch_dir.is_dir():
        raise FileNotFoundError(batch_dir)
    restored = 0
    for kind in KINDS:
        target_dir = data_dir / kind
        target_dir.mkdir(parents=True, exist_ok=True)
        for path in sorted(batch_dir.glob(f"*-{kind}.json")):
            match = REPORT_NAME.fullmatch(path.name)
            if not match or path.is_symlink() or not path.is_file():
                continue
            target = target_dir / path.name
            if target.exists():
                raise FileExistsError(target)
            _move(path, target)
            restored += 1
    write_manifest(data_dir, scan_reports(data_dir))
    return {"restored": restored}


def _move(src, dst):
    return src.rename(dst)


@contextmanager
def _locked(lock_path):
    with Path(lock_path).open("a") as lock:
        if fcntl is not None:
            fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            yield
        finally:
            if fcntl is not None:
                fcntl.flock(lock, fcntl.LOCK_UN)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, default=Path("/var/www/cashpro/data"))
    parser.add_argument("--archive-dir", type=Path, default=Path("/var/lib/cashpro-report-archive"))
    parser.add_argument("--retain", type=int, default=DEFAULT_RETAIN,
                        help="number of newest complete history days to keep online (default 5)")
    parser.add_argument("--today", default=None, help="override today's date (YYYY-MM-DD, for tests)")
    parser.add_argument("--dry-run", action="store_true", help="print the plan without moving files")
    parser.add_argument("--restore", metavar="BATCH_DIR", default=None,
                        help="move a batch directory back online and refresh the manifest")
    args = parser.parse_args()

    if args.restore:
        summary = restore(args.data_dir, Path(args.restore))
        print(f"Restored {summary['restored']} reports.")
        return

    result = archive(args.data_dir, args.archive_dir, today=args.today,
                     retain=args.retain, dry_run=args.dry_run)
    prefix = "[dry-run] " if args.dry_run else ""
    print(
        f"{prefix}Archived {result['archived']} reports for {len(result['archivedDates'])} dates. "
        f"Kept today {result['today']} and complete history days {result['keptHistory']}. "
        f"Batch: {result['batch'] or '—'}."
    )


if __name__ == "__main__":
    main()
