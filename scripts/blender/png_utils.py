"""Minimal dependency-free PNG reader used by the manifest/validation scripts.

The pipeline writes 8-bit, non-interlaced RGBA PNGs. Keeping this reader small
and explicit means validation does not depend on Pillow, ImageMagick, or a
browser being installed.
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"

# Blender stamps renders with Date/RenderTime/cycles.* text chunks. Those vary
# per run even when every pixel is identical, so drop text metadata to keep
# rebuilt atlases byte-for-byte reproducible.
STRIPPED_CHUNKS = {b"tEXt", b"zTXt", b"iTXt"}


class PngError(ValueError):
    pass


def strip_text_chunks(path: str | Path) -> int:
    """Remove textual metadata chunks in place; return the count removed."""
    path = Path(path)
    data = path.read_bytes()
    if not data.startswith(PNG_SIGNATURE):
        raise PngError(f"{path} is not a PNG")
    output = bytearray(PNG_SIGNATURE)
    offset = len(PNG_SIGNATURE)
    removed = 0
    while offset < len(data):
        if offset + 8 > len(data):
            raise PngError("Truncated PNG chunk header")
        length = struct.unpack(">I", data[offset : offset + 4])[0]
        chunk_type = data[offset + 4 : offset + 8]
        end = offset + 12 + length
        if end > len(data):
            raise PngError("Truncated PNG chunk")
        if chunk_type in STRIPPED_CHUNKS:
            removed += 1
        else:
            output.extend(data[offset:end])
        offset = end
        if chunk_type == b"IEND":
            break
    if removed:
        path.write_bytes(bytes(output))
    return removed


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _unfilter(raw: bytes, width: int, height: int, bpp: int = 4) -> list[bytearray]:
    stride = width * bpp
    rows: list[bytearray] = []
    previous = bytearray(stride)
    offset = 0
    for _ in range(height):
        filter_type = raw[offset]
        offset += 1
        line = bytearray(raw[offset : offset + stride])
        offset += stride
        if filter_type == 0:
            pass
        elif filter_type == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 0xFF
        elif filter_type == 2:
            for i in range(stride):
                line[i] = (line[i] + previous[i]) & 0xFF
        elif filter_type == 3:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + previous[i]) >> 1)) & 0xFF
        elif filter_type == 4:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                upper_left = previous[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + _paeth(left, previous[i], upper_left)) & 0xFF
        else:
            raise PngError(f"Unsupported PNG filter type {filter_type}")
        rows.append(line)
        previous = line
    if offset != len(raw):
        raise PngError(f"PNG IDAT has {len(raw) - offset} trailing bytes")
    return rows


def read_png_rgba(path: str | Path) -> tuple[int, int, list[bytearray]]:
    data = Path(path).read_bytes()
    if not data.startswith(PNG_SIGNATURE):
        raise PngError(f"{path} is not a PNG")
    offset = len(PNG_SIGNATURE)
    width = height = bit_depth = color_type = interlace = None
    idat = bytearray()
    while offset < len(data):
        if offset + 8 > len(data):
            raise PngError("Truncated PNG chunk header")
        length = struct.unpack(">I", data[offset : offset + 4])[0]
        chunk_type = data[offset + 4 : offset + 8]
        chunk_data = data[offset + 8 : offset + 8 + length]
        offset += 12 + length
        if chunk_type == b"IHDR":
            width, height, bit_depth, color_type, compression, filter_method, interlace = struct.unpack(
                ">IIBBBBB", chunk_data
            )
            if compression != 0 or filter_method != 0:
                raise PngError("Unsupported PNG compression/filter method")
        elif chunk_type == b"IDAT":
            idat.extend(chunk_data)
        elif chunk_type == b"IEND":
            break
    if width is None or height is None:
        raise PngError("PNG missing IHDR")
    if bit_depth != 8:
        raise PngError(f"Expected 8-bit PNG, got {bit_depth}-bit")
    if color_type != 6:
        raise PngError(f"Expected RGBA PNG (color type 6), got {color_type}")
    if interlace != 0:
        raise PngError("Interlaced PNGs are not supported")
    raw = zlib.decompress(bytes(idat))
    expected = height * (1 + width * 4)
    if len(raw) != expected:
        raise PngError(f"Unexpected IDAT size: {len(raw)} vs {expected}")
    rows = _unfilter(raw, width, height, bpp=4)
    return width, height, rows


def alpha_at(rows: list[bytearray], x: int, y: int) -> int:
    return rows[y][x * 4 + 3]


def alpha_bbox(
    rows: list[bytearray],
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    threshold: int = 8,
) -> tuple[int, int, int, int] | None:
    """Return (min_x, min_y, max_x, max_y) inclusive, or None if empty."""
    min_x = x1
    min_y = y1
    max_x = -1
    max_y = -1
    for y in range(y0, y1):
        row = rows[y]
        for x in range(x0, x1):
            if row[x * 4 + 3] > threshold:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
    if max_x < 0:
        return None
    return min_x, min_y, max_x, max_y


def alpha_coverage(
    rows: list[bytearray],
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    threshold: int = 8,
) -> tuple[int, int]:
    """Return (opaque_or_semi_pixels, total_pixels)."""
    count = 0
    for y in range(y0, y1):
        row = rows[y]
        for x in range(x0, x1):
            if row[x * 4 + 3] > threshold:
                count += 1
    return count, (x1 - x0) * (y1 - y0)
