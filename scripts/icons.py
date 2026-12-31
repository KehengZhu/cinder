"""Draws the Cinder icons and splash into webos/. Needs Pillow: python3 scripts/icons.py"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "webos"
BASE = (8, 8, 10)
N = 1024


def ramp(size, top, bottom):
    strip = Image.new("RGB", (1, size))
    for y in range(size):
        k = y / (size - 1)
        strip.putpixel((0, y), tuple(round(a + (b - a) * k) for a, b in zip(top, bottom)))
    return strip.resize((size, size))


def mark():
    """A coal: a disc lit from below, with a dark limb biting into its upper left."""
    disc = Image.new("L", (N, N))
    ImageDraw.Draw(disc).ellipse((262, 262, 762, 762), fill=255)
    limb = Image.new("L", (N, N))
    ImageDraw.Draw(limb).ellipse((176, 150, 646, 620), fill=255)
    shape = ImageChops.subtract(disc, limb.filter(ImageFilter.GaussianBlur(5)))
    fire = ramp(N, (255, 214, 150), (244, 74, 30))
    art = Image.new("RGB", (N, N))
    for blur, gain in ((130, 0.75), (46, 0.5)):
        halo = shape.filter(ImageFilter.GaussianBlur(blur)).point(lambda v, g=gain: int(v * g))
        art = ImageChops.screen(art, Image.composite(ramp(N, (255, 120, 50), (220, 50, 20)), Image.new("RGB", (N, N)), halo))
    art.paste(fire, mask=shape)
    return art


def on_base(art, size, scale):
    glow = art.resize((scale, scale), Image.LANCZOS)
    layer = Image.new("RGB", size)
    layer.paste(glow, ((size[0] - scale) // 2, (size[1] - scale) // 2))
    return ImageChops.add(Image.new("RGB", size, BASE), layer)


art = mark()
for px in (80, 130):
    crop = art.crop((132, 132, 892, 892))
    on_base(crop, (px, px), px).save(OUT / f"icon-{px}.png")
on_base(art, (1920, 1080), 620).save(OUT / "splash.png")
