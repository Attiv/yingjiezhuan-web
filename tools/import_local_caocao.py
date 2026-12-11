"""本机导入用户提供的《曹操传系列人物人设》PNG 动画，不解包至磁盘、不执行内容。
使用 python3 + Pillow + bsdtar。必须显式给出包路径。生成物受 gitignore 保护。
"""
from io import BytesIO
from pathlib import Path, PurePosixPath
from subprocess import run
from tempfile import NamedTemporaryFile
import argparse
import hashlib
import re

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PREFIX = '曹操传系列人物人设'
EXPECTED = '3fef842d81e4192a1ae2025c8b0fef7965cd6898f1d5a4df8a835b1147257243'
SOURCES = {
    'sword': 'NPC/轻步兵', 'heavy-infantry': 'NPC/重步兵', 'archer': 'NPC/弓兵', 'crossbow': 'NPC/弩兵',
    'light-cavalry': 'NPC/轻骑兵', 'heavy-cavalry': 'NPC/重骑兵',
    'bandit': 'NPC/盗贼', 'bandit-chief': 'NPC/盗贼头目', 'brawler': 'NPC/莽夫', 'strategist': 'NPC/策士',
    'transport': 'NPC/运输兵',
    'cao-cao-horse': '魏-人物/曹操(骑马)', 'cao-ren': '魏-人物/曹仁',
    'liu-bei-horse': '蜀-人物/刘备(骑马)',
    'guan-yu-horse': '蜀-人物/关羽(骑马)', 'guan-yu-foot': '蜀-人物/关羽', 'guan-ping': '蜀-人物/关平',
    'zhang-fei-horse': '蜀-人物/张飞(骑马)', 'zhang-fei-foot': '蜀-人物/张飞',
    'zhao-yun-horse': '蜀-人物/赵云(骑马)', 'zhao-yun-foot': '蜀-人物/赵云',
    'ma-chao-horse': '蜀-人物/马超(骑马)', 'huang-zhong-horse': '蜀-人物/黄忠(骑马)',
    'wei-yan': '蜀-人物/魏延', 'zhou-cang': '蜀-人物/周仓', 'zhuge-liang': '蜀-人物/诸葛亮',
    'xiahou-dun-horse': '魏-人物/夏侯敦(骑马)', 'xiahou-dun-foot': '魏-人物/夏侯敦',
    'zhang-liao-horse': '魏-人物/张辽(骑马)', 'zhang-he': '魏-人物/张合',
    'xu-huang-horse': '魏-人物/徐晃(骑马)', 'xu-huang-foot': '魏-人物/徐晃',
    'xu-chu-horse': '魏-人物/许褚(骑马)', 'xu-chu-foot': '魏-人物/许褚', 'pang-de': '魏-人物/庞德',
    'sima-yi': '魏-人物/司马懿', 'lu-xun': '吴-人物/陆逊', 'zhou-tai': '吴-人物/周泰',
    'gan-ning': '吴-人物/甘宁', 'huang-gai': '吴-人物/黄盖', 'sun-jian': '吴-人物/孙坚',
    'sun-ce': '吴-人物/孙策', 'sun-shangxiang': '吴-人物/孙尚香',
}

# 特殊模式不向外找素材；缺少的角色/机械用本包现成部件拼配。下列均为近似，不冒充原角色。
EXTRA_SOURCES = {'adviser': 'NPC/谋士', 'guard-foot': 'NPC/近卫兵', 'snake': 'NPC/蛇'}
DERIVED = {
    'war-chariot': ('transport', 'heavy-infantry'),
    'stone-carriage': ('transport', 'crossbow'),
    'beast-gan-ning': ('gan-ning', 'snake'),
    'beast-handlers': ('brawler', 'snake'),
    'liu-bei-foot': ('guard-foot',),
    'lu-bu-approx': ('ma-chao-horse',),
    'civilian': ('brawler',),
    'tribal': ('bandit-chief',),
}

# 选原图服装／马鞍／甲胄的精确色阶，保留肤色、钢铁、木车、马和蛇的天然色。
# 同一色阶贯穿站姿、行走、四方向和出手；不对整张棋子上色。
RED_TRIM = '6e0000 860000 9e0000 c30000 e70000 ff2400 ff4200'
ORANGE_TRIM = 'ad3129 c25502 ff6e00 ff7f00 ff952d'
BLUE_TRIM = '000056 00007a 001f7b 093f8c 11609d 1a80ae 22a0bf'
OLIVE_TRIM = '515100 656500 787800 8b8b00 9f9f00 c9c900 eded00'
UNIFORM_INPUT = {  # class variants only, not named artwork
    'sword': (ORANGE_TRIM,), 'heavy-infantry': (RED_TRIM, ORANGE_TRIM),
    'war-chariot': (RED_TRIM, ORANGE_TRIM, BLUE_TRIM, OLIVE_TRIM),
    'archer': (RED_TRIM, BLUE_TRIM), 'crossbow': (ORANGE_TRIM,),
    'stone-carriage': (RED_TRIM, ORANGE_TRIM, BLUE_TRIM, OLIVE_TRIM),
    'light-cavalry': (RED_TRIM, BLUE_TRIM), 'heavy-cavalry': (RED_TRIM, BLUE_TRIM),
    'bandit': (ORANGE_TRIM,), 'bandit-chief': (RED_TRIM, ORANGE_TRIM),
    'adviser': (RED_TRIM,), 'beast-handlers': (RED_TRIM,), 'brawler': (RED_TRIM,),
    'strategist': (RED_TRIM,),
    'tribal': ('6f4b29 8b6f38 93823f bf9954 d39e56',),
    'civilian': ('492400 693400 824100 9a4d00',),
    'transport': (BLUE_TRIM, OLIVE_TRIM),
}
UNIFORM_OUTPUT = {
    'red': '531a29 702036 952d41 c63a4f e65260 f97778 fba798',
    'blue': '132e68 1a418a 2455a5 3575c9 53a1e9 7bc8ff afe2ff',
    'green': '183c2e 1d5136 256843 348457 49a66d 6ac990 9ae5b0',
}


def uniform_palette(profile, side):
    dst = UNIFORM_OUTPUT[side].split()
    palette = {}
    for line in UNIFORM_INPUT[profile]:
        shades = line.split()
        for index, color in enumerate(shades):
            # source order is shadow → highlight; retain distinct shades in short ramps.
            target = round(index * 5 / (len(shades) - 1)) + 1 if line == OLIVE_TRIM else round(index * 6 / (len(shades) - 1))
            palette[tuple(bytes.fromhex(color))] = tuple(bytes.fromhex(dst[target]))
    return palette


def uniform(image, palette):
    changed = []
    for r, g, b, a in image.get_flattened_data():
        rgb = (r, g, b)
        changed.append((*palette.get(rgb, rgb), a) if a else (r, g, b, a))
    result = image.copy()
    result.putdata(changed)
    return result


def ensure(cond, message):
    if not cond:
        raise ValueError(message)


def list_pngs(source):
    out = run(['/usr/bin/bsdtar', '-tvf', str(source)], capture_output=True, text=True, check=True, timeout=15)
    lines = out.stdout.splitlines()
    ensure(0 < len(lines) <= 280, '包内文件数量超限')
    total, listing = 0, {}
    for line in lines:
        fields = line.split(maxsplit=8)
        ensure(len(fields) == 9 and fields[0][0] in '-d', '不支持的归档条目或链接')
        name = fields[8]
        p = PurePosixPath(name)
        ensure(not p.is_absolute() and p.parts and p.parts[0] == PREFIX and '..' not in p.parts
               and '\\' not in name and all(ch.isprintable() for ch in name), '归档路径无效')
        size = int(fields[4])
        ensure(0 <= size <= 300_000, '解包单项太大')
        total += size
        if fields[0][0] == '-' and p.suffix == '.png':
            ensure(len(p.parts) == 4 and name not in listing and size <= 70_000, '图像条目异常')
            listing[name] = size
    ensure(total <= 3_300_000, '解包总大小超限')
    return listing


def exact_png(source, path, listing, wh):
    size = listing[path]
    result = run(['/usr/bin/bsdtar', '-xOf', str(source), '--', path], capture_output=True, check=True, timeout=10)
    data = result.stdout
    ensure(len(data) == size and data[:8] == b'\x89PNG\r\n\x1a\n' and data[12:16] == b'IHDR', 'PNG 签名或长度不符')
    dims = (int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big'))
    ensure(dims == wh, '图集尺寸不符: ' + path + ' ' + str(dims))
    im = Image.open(BytesIO(data), formats=('PNG',))
    ensure(im.size == wh and getattr(im, 'n_frames', 1) == 1, '不导入 APNG 或尺寸异常的图片')
    return im.convert('RGBA')


def frame(im, w, index, row, inset=0):
    """每一格取自独立切片，不裁入邻帧。待机 48×64 横向补到 64，攻击本身 64×64。"""
    sprite = im.crop((index * w, row * 64, (index + 1) * w, (row + 1) * 64))
    ensure(sprite.getchannel('A').getbbox() is not None, '选中空白帧')
    z = Image.new('RGBA', (64, 64))
    z.paste(sprite, (inset, 0))
    return z.resize((96, 96), Image.Resampling.NEAREST)


def recolor(image, role):
    """只改主装备布/金属色相，不改变人脸轮廓或武器。"""
    z = image.copy()
    result = []
    for r, g, b, a in image.get_flattened_data():
        if a and role == 'liu-bei-foot' and b > r + 15 and b > g + 12:
            r, g, b = max(r, 8), b, (g + r) // 2
        elif a and role == 'lu-bu-approx' and r > b + 24 and g > b + 16 and abs(r - g) < 48:
            r, g, b = min(255, r + 18), (g + b) // 2, max(b, 16)
        elif a and role == 'civilian' and r > g + 38 and r > b + 36:
            r, g, b = (r * 2 + g) // 3, (r + 2 * g) // 3, (g + b) // 2
        elif a and role == 'tribal' and r > b + 36 and 23 < g < 177:
            r, g, b = (r + g) // 2, min(255, g + 26), max(b, (g * 2) // 3)
        result.append((r, g, b, a))
    z.putdata(result)
    return z


def composite(base, prop, role, row):
    """人物、车和蛇都只来自 RAR；把剪影缩到足下同一格，不跨格或盖住人物面部。"""
    z = Image.new('RGBA', (96, 96))

    def put(frame, x, bottom, max_w, max_h):
        v = frame.crop(frame.getchannel('A').getbbox())
        v.thumbnail((max_w, max_h), Image.Resampling.NEAREST)
        z.alpha_composite(v, (max(0, min(96 - v.width, x - v.width // 2)), max(0, bottom - v.height)))

    side = -1 if row == 1 else 1 if row == 2 else 0
    if role.startswith('beast-'):
        put(base, 43 - side * 8, 81, 68, 73)
        put(prop, 67 + side * 9, 89, 44, 35)
    elif role == 'war-chariot':
        # 把兵员放到运输车后/车上，保留车轮及前部木构。
        put(prop, 41 - side * 9, 75, 53, 54)
        put(base, 52 + side * 8, 91, 72, 56)
    else:
        # 车架在下、放大的弩柄在同一格上方，区分运输和远程攻城剪影。
        put(base, 47, 92, 76, 45)
        put(prop, 52 + side * 8, 75, 77, 60)
    return z


def convert(source, dest):
    ensure(source.is_file() and source.stat().st_size < 3_000_000, '素材文件不存在或太大')
    ensure(hashlib.sha256(source.read_bytes()).hexdigest() == EXPECTED, '不是已审核的用户素材包；不要导入其它文件')
    listing = list_pngs(source)
    ensure(not dest.is_symlink(), '输出路径不可是链接')
    dest.mkdir(exist_ok=True, mode=0o700)
    atlases = {}
    for id, folder in (SOURCES | EXTRA_SOURCES).items():
        label = folder.rsplit('/', 1)[1]
        base = f'{PREFIX}/{folder}/{label}'
        width = 64 if id == 'snake' else 48
        walk = exact_png(source, base + '.png', listing, (4 * width, 258 if id == 'zhao-yun-foot' else 256))
        attack = exact_png(source, base + '_melee.png', listing, (256, 256))
        frames = []
        for row in range(4):
            # 走路四帧依序是左脚、归中、右脚、归中；取中立作待机，左右脚交替迈步。
            frames.extend(frame(walk, width, f, row, (64 - width) // 2) for f in (1, 3, 0, 2))
            frames.extend(frame(attack, 64, f, row) for f in range(4))
        atlases[id] = frames

    for id, keys in DERIVED.items():
        frames = []
        for index, base in enumerate(atlases[keys[0]]):
            if len(keys) == 2:
                frames.append(composite(base, atlases[keys[1]][index], id, index // 8))
            else:
                frames.append(recolor(base, id))
        atlases[id] = frames

    for profile in UNIFORM_INPUT:
        for side in UNIFORM_OUTPUT:
            colors = uniform_palette(profile, side)
            atlases[f'{profile}--{side}'] = [uniform(frame, colors) for frame in atlases[profile]]

    for id, frames in atlases.items():
        ensure(re.fullmatch(r'[a-z-]+', id), '输出名无效')
        out = Image.new('RGBA', (8 * 96, 4 * 96))
        for i, sprite in enumerate(frames):
            out.paste(sprite, (i % 8 * 96, i // 8 * 96))
        # 对目标目录只写固定文件，不跟随链接；通过原子替换发布完整的一张 PNG。
        final = dest / f'{id}.png'
        ensure(not final.is_symlink(), '输出文件不可是链接')
        with NamedTemporaryFile(dir=dest, prefix='.sprite-', suffix='.png', delete=False) as f:
            tmp = Path(f.name)
        try:
            out.save(tmp, 'PNG', optimize=True)
            tmp.replace(final)
        finally:
            tmp.unlink(missing_ok=True)
    print(f'已生成 {len(atlases)} 套本机图集（纯 RAR 素材和本包近似拼配）。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    convert(parser.parse_args().archive, ROOT / 'src' / 'local-caocao')
