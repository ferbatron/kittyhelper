"""Require a standalone JS bundle and physical-phone libraries in an APK."""
import sys
import zipfile


def verify_apk(path):
    with zipfile.ZipFile(path) as apk:
        names = set(apk.namelist())
        if 'assets/index.android.bundle' not in names:
            raise ValueError('Release JavaScript bundle is missing; this APK would require Metro')
        if not any(name.startswith('lib/arm64-v8a/') and name.endswith('.so') for name in names):
            raise ValueError('ARM64 libraries are missing; this APK cannot run on modern Android phones')


if __name__ == '__main__':
    verify_apk(sys.argv[1])
    print('Standalone Android bundle and ARM64 libraries verified.')
