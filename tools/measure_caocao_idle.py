"""Generate special-mode size references without changing any pixels in the source atlases."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import median

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
CELL = 96
OPAQUE = [0] * 128 + [255] * 128


def measure(atlases: Path) -> dict[str, int]:
    sizes: dict[str, int] = {}
    for file in sorted(atlases.glob("*.png")):
        with Image.open(file) as image:
            if image.size != (CELL * 8, CELL * 4) or image.mode != "RGBA":
                raise ValueError(f"{file.name}: expected four 8-frame RGBA directions")
            alpha = image.getchannel("A").point(OPAQUE)
            idle_heights = []
            for row in range(4):
                for col in range(2):
                    box = alpha.crop(
                        (col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL)
                    ).getbbox()
                    if box is None:
                        raise ValueError(f"{file.name}: empty idle frame ({row}, {col})")
                    idle_heights.append(box[3] - box[1])
            # Median across the eight idle poses does not reward weapons/strike trails or one tall frame.
            sizes[file.stem] = int(median(idle_heights) + 0.5)
    if not sizes:
        raise ValueError("no runtime atlases")
    return sizes


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    target = ROOT / "src" / "data" / "caocao-idle-heights.json"
    content = json.dumps(measure(ROOT / "src" / "battle-atlases"), indent=2) + "\n"
    if args.check:
        if target.read_text(encoding="utf-8") != content:
            cli.error("atlas visible-height table is out of date")
    else:
        target.write_text(content, encoding="utf-8")


if __name__ == "__main__":
    main()
