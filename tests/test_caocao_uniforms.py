"""Verify the published atlas bundle without any local import or original image files."""
from pathlib import Path
from unittest import TestCase

from PIL import Image, ImageChops

from tools.import_local_caocao import UNIFORM_INPUT, UNIFORM_OUTPUT, uniform, uniform_palette


class UniformPalettes(TestCase):
    def test_preserve_non_uniform_and_transparency(self):
        pixels = [(195, 0, 0, 255), (237, 211, 164, 255), (119, 119, 119, 255),
                  (128, 91, 42, 255), (195, 0, 0, 0)]
        source = Image.new('RGBA', (5, 1))
        source.putdata(pixels)
        for side, dominant in [('red', 0), ('green', 1), ('blue', 2)]:
            out = list(uniform(source, uniform_palette('archer', side)).get_flattened_data())
            self.assertEqual(out[1:], pixels[1:])
            self.assertEqual(out[0][dominant], max(out[0][:3]))

    def test_committed_uniforms_match_alpha_and_keep_color_in_every_frame(self):
        root = Path(__file__).resolve().parents[1] / 'src' / 'battle-atlases'
        self.assertEqual(len(tuple(root.glob('*.png'))), 87)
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
