"""The running MoodyDuck version."""

import re
from functools import cache
from importlib import metadata
from pathlib import Path

_PYPROJECT = Path(__file__).resolve().parents[2] / "pyproject.toml"
_VERSION_LINE = re.compile(r'^version\s*=\s*"([^"]+)"', re.MULTILINE)


@cache
def get_version():
    # In a source checkout (which includes editable installs, as in the
    # container), pyproject.toml is the truth: installed metadata is only
    # refreshed on reinstall and goes stale after a version bump.
    try:
        match = _VERSION_LINE.search(_PYPROJECT.read_text(encoding="utf-8"))
        if match:
            return match.group(1)
    except OSError:
        pass
    try:
        return metadata.version("moodyduck")
    except metadata.PackageNotFoundError:
        return None
