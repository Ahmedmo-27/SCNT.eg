"""Writes the small image copies the storefront serves. Originals are never changed.

Run after adding a PNG to one of the folders below:  python scripts/generate_webp.py
Existing copies are skipped. To change an image, give it a new filename:
browsers keep images for a year.
"""
from pathlib import Path
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "client" / "public"
PNGS = [
    *PUBLIC.glob("Products/*.png"),
    *PUBLIC.glob("collections/covers/*.png"),
    PUBLIC / "Hero Section Image.png",
]


def save(src: Path, dest: Path, max_width: int | None = None, quality: int = 82) -> None:
    if dest.exists():
        return
    with Image.open(src) as im:
        mode = "RGBA" if im.mode == "RGBA" or "transparency" in im.info else "RGB"
        im = im.convert(mode)
        if max_width:
            im.thumbnail((max_width, im.height), Image.LANCZOS)
        im.save(dest, "WEBP", quality=quality, method=6)
    print(f"{src.stat().st_size // 1024:>6} KB -> {dest.stat().st_size // 1024:>4} KB  {dest.name}")


for png in PNGS:
    save(png, png.with_suffix(".webp"))
save(PUBLIC / "brand-heritage.png", PUBLIC / "brand-heritage.webp", max_width=1000, quality=60)
for png in PUBLIC.glob("gender/*.png"):
    save(png, png.with_suffix(".webp"), max_width=1120, quality=78)

# These were saved as large JPEGs under a .webp name.
for old in PUBLIC.glob("matcher/vibes/*.webp"):
    if not old.stem.endswith("-sm"):
        save(old, old.with_name(f"{old.stem}-sm.webp"))
for name in ("daylight-leisure", "formal-signature"):
    save(PUBLIC / f"matcher/categories/{name}.webp", PUBLIC / f"matcher/categories/{name}-sm.webp")

with Image.open(PUBLIC / "SCNT.eg_Monogram.png") as logo:
    logo = logo.convert("RGBA")
    side = max(logo.size)
    at = ((side - logo.width) // 2, (side - logo.height) // 2)
    favicon = Image.new("RGBA", (side, side))
    favicon.paste(logo, at)
    favicon.resize((96, 96), Image.LANCZOS).save(PUBLIC / "favicon-96.png", optimize=True)
    touch = Image.new("RGBA", (side, side), "#f3eee6")
    touch.alpha_composite(logo, at)
    touch.convert("RGB").resize((180, 180), Image.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)
