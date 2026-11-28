"""Package freshly compiled frontend assets tied to their source fingerprint."""
from zipfile import ZIP_DEFLATED, ZipFile

from scripts.launch import ROOT, frontend_build_key, run


def main():
    frontend = ROOT / 'frontend'
    run(['npm', 'run', 'build'], frontend)
    dist = frontend / 'dist'
    with ZipFile(frontend / 'release-ui.zip', 'w', ZIP_DEFLATED) as archive:
        archive.comment = frontend_build_key(frontend).encode('ascii')
        for path in sorted(dist.rglob('*')):
            if path.is_file():
                archive.write(path, path.relative_to(dist))


if __name__ == '__main__':
    main()
