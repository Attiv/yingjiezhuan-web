"""战斗特写不能把原版受击姿势混进攻击动画。"""
import importlib.util
import json
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def load_tool(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


full = load_tool("make_full_assets")
original = load_tool("make_original_assets")


def pose(image):
    image = image.convert("RGBA")
    image = image.crop(image.getbbox())
    return image.size, image.tobytes()


class CutinAssetTests(unittest.TestCase):
    def test_attacks_exclude_both_original_hurt_poses(self):
        actors = json.loads((ROOT / "public/assets/manifest.json").read_text())["cutin"]["actors"]
        for cls, slug, start, count, idle, impact in full.CUTIN:
            with self.subTest(actor=slug):
                source = original.cutin_sheet(ROOT / "original/extract", start, count, cls == 5)
                width = source.width // count
                reactions = {pose(source.crop((i * width, 0, (i + 1) * width, source.height)))
                             for i in (count - 2, count - 1)}
                frames, _ = full.cutin_frames(ROOT / "original/extract", start, count, idle, impact,
                                             cls == 5, cls in full.RANGED)
                self.assertTrue(all(pose(frame) not in reactions for frame in frames[60:120]),
                                f"{slug} 生成的攻击段混入受击姿势")
                self.assertTrue(reactions.issubset({pose(frame) for frame in frames[120:150]}),
                                f"{slug} 守方受击段必须保留受击与后仰姿势")
                actor = actors[f"cls{cls}"]
                sheet = Image.open(ROOT / "public/assets" / actor["sheet"])
                w, h = actor["frameWidth"], actor["frameHeight"]
                for frame in actor["anims"]["attack"]["frames"]:
                    x, y = frame % 16 * w, frame // 16 * h
                    self.assertTrue(pose(sheet.crop((x, y, x + w, y + h))) not in reactions,
                                    f"{slug} 发布图集第 {frame} 帧混入受击姿势")

    def test_legacy_attack_tables_stop_before_hurt(self):
        for _, slug, _, count, _, impact in original.CUTIN_CLASSES:
            with self.subTest(actor=slug):
                self.assertLess(impact, count - 2)


if __name__ == "__main__":
    unittest.main()
