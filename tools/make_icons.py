"""Generate the app icons (stdlib only, no Pillow needed).

Usage: python tools/make_icons.py
Writes PNGs into public/icons/. The design matches public/icons/icon.svg: a record-like disc.
"""
import math
import struct
import zlib
from pathlib import Path

BG = (0x12, 0x12, 0x12)
ACCENT = (0xF0, 0xA0, 0x30)

# (radius as fraction of size, colour), drawn in order
CIRCLES = [(0.36, ACCENT), (0.13, BG), (0.045, ACCENT)]


def render(size):
    rows = []
    c = size / 2
    for y in range(size):
        row = bytearray([0])  # filter type: none
        for x in range(size):
            d = math.hypot(x + 0.5 - c, y + 0.5 - c)
            col = BG
            for r, colour in CIRCLES:
                a = max(0.0, min(1.0, r * size - d + 0.5))  # antialiased edge
                if a:
                    col = tuple(round(colour[i] * a + col[i] * (1 - a)) for i in range(3))
            row += bytes(col)
        rows.append(bytes(row))
    return b"".join(rows)


def png(size):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(render(size), 9)) + chunk(b"IEND", b""))


def main():
    out = Path(__file__).resolve().parent.parent / "public" / "icons"
    out.mkdir(exist_ok=True)
    # The disc stays inside the maskable safe zone (radius 0.4), so one design fits all.
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512),
                       ("icon-maskable-512.png", 512), ("apple-touch-icon.png", 180)]:
        (out / name).write_bytes(png(size))
        print("wrote", out / name)


if __name__ == "__main__":
    main()
