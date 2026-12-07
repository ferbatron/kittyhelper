"""Deterministic asset packaging. Requires Pillow only when regenerating assets."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets'
DEST.mkdir(exist_ok=True)
head = Image.open(ROOT / 'docs/src/mascot.png').convert('RGBA')
head = head.crop(head.getchannel('A').getbbox())

def contain(image, size):
    result = image.copy()
    result.thumbnail((size, size), Image.Resampling.LANCZOS)
    return result

def centered(image, canvas):
    canvas.alpha_composite(image, ((canvas.width-image.width)//2, (canvas.height-image.height)//2))
    return canvas

centered(contain(head, 740), Image.new('RGBA', (1024, 1024), '#EDE7FF')).convert('RGB').save(DEST / 'icon.png', optimize=True)
centered(contain(head, 614), Image.new('RGBA', (1024, 1024))).save(DEST / 'adaptive-icon.png', optimize=True)
centered(contain(head, 240), Image.new('RGBA', (320, 320))).save(DEST / 'splash.png', optimize=True)
mask = head.getchannel('A').point(lambda alpha: 255 if alpha >= 128 else 0)
silhouette = Image.new('RGBA', head.size, 'white')
silhouette.putalpha(mask)
centered(contain(silhouette, 614), Image.new('RGBA', (1024, 1024))).save(DEST / 'monochrome-icon.png', optimize=True)
centered(contain(silhouette, 80), Image.new('RGBA', (96, 96))).save(DEST / 'notification-icon.png', optimize=True)
contain(head, 512).save(DEST / 'mascot.webp', lossless=True)
peek = Image.open(ROOT / 'docs/src/mascot-peek.png').convert('RGBA')
peek.thumbnail((560, 400), Image.Resampling.LANCZOS)
peek.save(DEST / 'mascot-peek.webp', lossless=True)
