import importlib.util
import os
from pathlib import Path
import plistlib
import tempfile
import unittest
import zipfile


def load_script(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


package_app = load_script('package-ios').package_app
verify_apk = load_script('verify-apk').verify_apk


class ArtifactTests(unittest.TestCase):
    def test_iphone_archive_contains_standalone_bundle_in_correct_payload(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / 'KittyHelper.xcarchive'
            app = archive / 'Products' / 'Applications' / 'KittyHelper.app'
            app.mkdir(parents=True)
            info = {'CFBundleIdentifier': 'app.kittyhelper.mobile', 'CFBundleSupportedPlatforms': ['iPhoneOS'],
                    'CFBundleExecutable': 'KittyHelper', 'CFBundleVersion': '1001'}
            (app / 'Info.plist').write_bytes(plistlib.dumps(info))
            (app / 'KittyHelper').write_bytes(b'fixture executable')
            (app / 'KittyHelper').chmod(0o755)
            (app / 'main.jsbundle').write_bytes(b'fixture Hermes bundle')
            output = Path(temporary) / 'app.ipa'
            package_app(archive, output)
            with zipfile.ZipFile(output) as ipa:
                self.assertIn('Payload/KittyHelper.app/main.jsbundle', ipa.namelist())
                if os.name != 'nt':
                    self.assertTrue(ipa.getinfo('Payload/KittyHelper.app/KittyHelper').external_attr >> 16 & 0o111)
            info['CFBundleSupportedPlatforms'] = ['iPhoneSimulator']
            (app / 'Info.plist').write_bytes(plistlib.dumps(info))
            with self.assertRaisesRegex(ValueError, 'Simulator'):
                package_app(archive, Path(temporary) / 'invalid.ipa')
            info['CFBundleSupportedPlatforms'] = ['iPhoneOS']
            (app / 'Info.plist').write_bytes(plistlib.dumps(info))
            (app / 'main.jsbundle').unlink()
            with self.assertRaisesRegex(ValueError, 'bundle is missing'):
                package_app(archive, Path(temporary) / 'missing.ipa')

    def test_android_artifact_requires_bundle_and_phone_libraries(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'app.apk'
            with zipfile.ZipFile(output, 'w') as apk:
                apk.writestr('lib/arm64-v8a/libapp.so', b'fixture')
            with self.assertRaisesRegex(ValueError, 'bundle is missing'):
                verify_apk(output)
            with zipfile.ZipFile(output, 'a') as apk:
                apk.writestr('assets/index.android.bundle', b'fixture')
            verify_apk(output)


if __name__ == '__main__':
    unittest.main()
