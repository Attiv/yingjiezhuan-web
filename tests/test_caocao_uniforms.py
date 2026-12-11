"""Verify the published atlas bundle without any local import or original image files."""
import json
from pathlib import Path
from unittest import TestCase

from PIL import Image, ImageChops

from tools.import_local_caocao import UNIFORM_INPUT, UNIFORM_OUTPUT, uniform, uniform_palette
from tools.measure_caocao_idle import measure


class UniformPalettes(TestCase):
    def test_idle_height_table_matches_all_runtime_atlases(self):
        src = Path(__file__).resolve().parents[1] / 'src'
        actual = json.loads((src / 'data' / 'caocao-idle-heights.json').read_text(encoding='utf8'))
        self.assertEqual(actual, measure(src / 'battle-atlases'))
        self.assertEqual(len(actual), 88)

    def test_preserve_non_uniform_and_transparency(self):
        pixels = [(195, 0, 0, 255), (237, 211, 164, 255), (119, 119, 119, 255),
                  (128, 91, 42, 255), (195, 0, 0, 0)]
        source = Image.new('RGBA', (5, 1))
        source.putdata(pixels)
        for side, dominant in [('red', 0), ('green', 1), ('blue', 2)]:
            out = list(uniform(source, uniform_palette('archer', side)).get_flattened_data())
            self.assertEqual(out[1:], pixels[1:])
            self.assertEqual(out[0][dominant], max(out[0][:3]))

    def test_li_ming_has_woman_and_original_tiger_in_every_action(self):
        root = Path(__file__).resolve().parents[1] / 'src' / 'battle-atlases'
        with Image.open(root / 'li-ming-tiger.png') as atlas:
            self.assertEqual(atlas.size, (768, 384))
            for row in range(4):
                poses = []
                for pose in range(8):
                    sprite = atlas.crop((pose * 96, row * 96, (pose + 1) * 96, (row + 1) * 96))
                    rgba = sprite.get_flattened_data()
                    self.assertGreater(sum(px == (233, 135, 51, 255) for px in rgba), 25, '虎的橙色主体')
                    self.assertGreater(sum(px == (32, 23, 19, 255) for px in rgba), 35, '虎的黑色粗条纹')
                    self.assertGreater(sum(px[3] and px[1] >= px[0] + 20 and px[2] >= px[0] + 20 for px in rgba), 20, '女性的青衣')
                    poses.append(sprite.tobytes())
                self.assertNotEqual(poses[0], poses[2], '歩法需要独立动作帧')
                self.assertNotEqual(poses[4], poses[6], '蓄力和扑击不能相同')

    def test_committed_uniforms_match_alpha_and_keep_color_in_every_frame(self):
        root = Path(__file__).resolve().parents[1] / 'src' / 'battle-atlases'
        self.assertEqual(len(tuple(root.glob('*.png'))), 88)
        self.assertEqual(len(tuple(root.glob('*--*.png'))), 51)
        for name in UNIFORM_INPUT:
            with Image.open(root / (name + '--red.png')) as pic:
                base = pic.convert('RGBA')
            for side in UNIFORM_OUTPUT:
                with self.subTest(profile=name, side=side), Image.open(root / f'{name}--{side}.png') as pic:
                    self.assertEqual(pic.size, (8 * 96, 4 * 96))
                    self.assertEqual(pic.mode, 'RGBA')
                    self.assertIsNone(ImageChops.difference(base.getchannel('A'), pic.getchannel('A')).getbbox())
                    if side == 'red':
                        continue
                    changed = ImageChops.difference(base.convert('RGB'), pic.convert('RGB')).convert('L')
                    for i in range(32):
                        x, y = i % 8 * 96, i // 8 * 96
                        frame = changed.crop((x, y, x + 96, y + 96))
                        self.assertGreaterEqual(96 * 96 - frame.histogram()[0], 90, f'frame {i}')
