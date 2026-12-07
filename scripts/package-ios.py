"""Package an unsigned iPhone archive for local signing, preserving executable modes and symlinks."""
import argparse
import os
from pathlib import Path
import plistlib
import stat
import zipfile


def package_app(archive: Path, output: Path):
    apps = list((archive / 'Products' / 'Applications').glob('*.app'))
    if len(apps) != 1:
        raise ValueError('Expected exactly one application in the iPhone archive')
    app = apps[0]
    with (app / 'Info.plist').open('rb') as source:
        info = plistlib.load(source)
    if info.get('CFBundleSupportedPlatforms') != ['iPhoneOS']:
        raise ValueError('This must be an iPhoneOS device build, not an iOS Simulator app')
    if info.get('CFBundleIdentifier') != 'app.kittyhelper.mobile':
        raise ValueError('Refusing to package a different app identifier')
    if not (app / 'main.jsbundle').is_file():
        raise ValueError('Release JS bundle is missing; this app would require Metro')
    executable = app / info['CFBundleExecutable']
    if not executable.is_file():
        raise ValueError('Application executable is missing')
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as ipa:
        for root, directories, files in os.walk(app, followlinks=False):
            for name in sorted(directories + files):
                source = Path(root) / name
                relative = Path('Payload') / app.name / source.relative_to(app)
                if source.is_symlink():
                    entry = zipfile.ZipInfo(relative.as_posix())
                    entry.create_system = 3
                    entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                    ipa.writestr(entry, os.readlink(source))
                elif source.is_file():
                    ipa.write(source, relative.as_posix())
    return info


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('archive', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    metadata = package_app(args.archive, args.output)
    print(f"Packaged unsigned iPhone app {metadata['CFBundleIdentifier']} build {metadata['CFBundleVersion']}: {args.output}")
