"""Verify the owner-approved P11 archive and stage it for private review."""
import hashlib
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


def stage_p11(root: Path, archive: Path):
    state = (root / "docs/blueprint/v1.0/STATE.md").read_text(encoding="utf-8")
    hashes = re.findall(r"^.*`Labbily-P11-Revision-3\.zip`.*?Archive SHA-256: `([0-9a-f]{64})`", state, re.M)
    if len(hashes) != 1:
        raise ValueError("Expected one P11 Revision 3 approval digest in STATE.md")
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != hashes[0]:
            raise ValueError("P11 archive SHA-256 differs from STATE.md")
        stream.seek(0)
        try:
            with ZipFile(stream) as bundle:
                return _stage(root, bundle, digest)
        except BadZipFile as error:
            raise ValueError("Invalid P11 ZIP or damaged entry") from error


def _stage(root, bundle, digest):
    private = root / ".ltees"
    dest = private / ("p11-" + digest)
    if private.is_symlink() or dest.is_symlink() or dest.exists():
        raise ValueError("Refusing to overwrite or redirect the private staging directory")
    private.mkdir(mode=0o700, exist_ok=True)
    with TemporaryDirectory(dir=private) as temp:
        unpacked = Path(temp) / "package"
        unpacked.mkdir(mode=0o700)
        for entry in bundle.infolist():
            path = PurePosixPath(entry.filename)
            if (path.is_absolute() or ".." in path.parts or "\\" in entry.filename or
                    stat.S_ISLNK(entry.external_attr >> 16)):
                raise ValueError("Unsafe P11 archive entry")
            target = unpacked / path
            if entry.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(entry) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
        starts = list(unpacked.rglob("START-P11.md"))
        if len(starts) != 1 or not starts[0].is_file():
            raise ValueError("Expected one START-P11.md")
        start = dest / starts[0].relative_to(unpacked)
        unpacked.rename(dest)
    return {"sha256": digest, "start": str(start.relative_to(root))}
