"""构建李明四向棋子：已授权素材包的舞女剪影，加原创低分辨率条纹虎。

仅从归档按名称读取通过校验的源 PNG，不解包文件到磁盘。PNG 的 32 个运行帧与既有战场格式相同。
"""
import argparse
import hashlib
from pathlib import Path

from PIL import Image, ImageDraw

if __package__:
    from .import_local_caocao import EXPECTED, PREFIX, ensure, exact_png, frame, list_pngs, uniform
else:
    from import_local_caocao import EXPECTED, PREFIX, ensure, exact_png, frame, list_pngs, uniform

# 布甲是蓝绿套色，红色舞衣和铃改为茶色革甲／黄铜；肤色、黑发、轮廓不换。
ATTIRE = {
    **dict(zip('3e3e00 515100 787800 8b8b00 9f9f00 c9c900 dbdb00 ffff00'.split(),
               '103434 105051 186563 267d76 37998d 50bbaa 72cdb6 9ce0c0'.split())),
    **dict(zip('4a0000 6e0000 860000 9e0000 c30000 e70000 ff0000 ff6aff'.split(),
               '452927 5b3329 703f2c 88522f a66939 ca8d47 ebb65c f6d88b'.split())),
}
KEEPER_PALETTE = {tuple(bytes.fromhex(a)): tuple(bytes.fromhex(b)) for a, b in ATTIRE.items()}

# 原创老虎调色板。保持粗黑轮廓，耳、额头、条纹、白颊和长尾在小格也可辨认。
INK = '#201713'
DEEP = '#6d391d'
MID = '#b95a23'
ORANGE = '#e98733'
GOLD = '#ffc465'
CREAM = '#ffe6a9'
WHITE = '#f7f1d6'
SHADOW = '#37271d'


def tiger_side(pose):
    """右向轮廓。走姿交替前后腿；第 5 / 6 格发力，防止 8 帧只展示同一姿势。"""
    im = Image.new('RGBA', (40, 30))
    d = ImageDraw.Draw(im)
    run = pose in (2, 3, 5, 6)
    strike = pose in (5, 6)
    crouch = pose == 4
    low = 2 if crouch else -1 if strike else 0

    def polygon(points, fill, outline=None):
        d.polygon([(x, y + low) for x, y in points], fill=fill, outline=outline)

    # 阴影、尾（有向上钩回，尾尖和三道横纹始终有辨识度）。
    d.ellipse((4, 25, 35, 28), fill=SHADOW)
    lift = -1 if pose in (1, 3, 5) else 1
    curve = [(13, 16 + low), (8, 16 + low), (5, 13), (4, 9 + lift), (2, 8 + lift), (1, 10 + lift)]
    d.line(curve, fill=INK, width=5)
    d.line(curve, fill=MID, width=3)
    d.line([(7, 14), (9, 14)], fill=INK, width=2)
    d.line([(4, 10 + lift), (5, 11 + lift)], fill=INK, width=2)
    d.point((1, 9 + lift), fill=CREAM)
    # 远侧腿穿插身体，近腿独立摆动以形成低重心扑步。
    rear = -3 if pose in (2, 5) else 3 if pose in (3, 6) else 0
    front = 5 if strike else -2 if pose == 3 else 2 if pose == 2 else 0
    polygon([(13, 19), (17, 20), (16+rear, 25), (12+rear, 25), (12, 22)], MID, INK)
    polygon([(27, 19), (30, 19), (30-front//2, 25), (26-front//2, 25), (26, 22)], DEEP, INK)
    polygon([(8, 13), (13, 10), (22, 10), (29, 9), (33, 13), (30, 18), (24, 22), (14, 23), (9, 20)], ORANGE, INK)
    polygon([(10, 14), (15, 12), (23, 12), (28, 11), (25, 15), (16, 16), (11, 19)], GOLD)
    polygon([(12, 20), (18, 20), (25, 18), (27, 19), (23, 21), (15, 22)], CREAM)
    for x, depth in [(12, 4), (17, 6), (22, 4), (26, 5)]:
        polygon([(x, 11), (x+2, 11), (x+1, 11+depth), (x-1, 13+depth)], INK)
    polygon([(11, 18), (15, 19), (13-rear, 25), (10-rear, 26), (7-rear, 25), (9, 23)], ORANGE, INK)
    polygon([(25, 16), (30, 18), (29, 21), (30+front, 23), (31+front, 25), (27+front, 26), (24, 22)], ORANGE, INK)
    d.line([(9-rear, 24+low),(11-rear, 24+low)], fill=CREAM)
    d.line([(28+front,24+low),(30+front,24+low)], fill=CREAM)
    if run:
        d.point((28+front,25+low),fill=WHITE)
    # 右向的耳、脸、颊毛与眼睛；攻击帧张口，没有外加粒子盖住身体。
    n = 2 if strike else 0
    polygon([(26+n, 8), (27+n, 5), (30+n, 5), (31+n, 8), (34+n, 7), (36+n, 9), (36+n, 12), (37+n, 13), (36+n, 17), (32+n, 19), (27+n, 17), (25+n, 13)], ORANGE, INK)
    polygon([(27+n, 6), (29+n, 6), (29+n, 8), (27+n, 8)], DEEP)
    polygon([(27+n, 11), (30+n, 9), (33+n, 9), (35+n, 11), (33+n, 13), (28+n, 14)], GOLD)
    polygon([(31+n, 13), (35+n, 12), (36+n, 13), (35+n, 16), (32+n, 17), (28+n, 16)], WHITE)
    polygon([(27+n, 10), (28+n, 9), (32+n, 10), (29+n, 11), (27+n, 11)], INK)
    polygon([(26+n, 13), (28+n, 12), (30+n, 13), (28+n, 14)], INK)
    d.point((33+n,11+low),fill=INK)
    d.point((36+n,13+low),fill=INK)
    d.line([(31+n, 16+low), (35+n, 16+low)], fill=INK)
    if strike:
        d.point((35+n, 16+low),fill=WHITE)
    return im


def tiger_vertical(pose, away):
    """朝镜头／背镜头各有一套，不能把横向虎硬转 90°。"""
    im = Image.new('RGBA', (29, 32))
    d = ImageDraw.Draw(im)
    stride = -1 if pose == 2 else 1 if pose == 3 else 0
    pounce = pose in (5, 6)
    hop = -2 if pounce and away else 1 if pounce else 0
    d.ellipse((3,25,26,30),fill=SHADOW)
    # 长尾和两层腿。
    sway=2 if pose in (1,3,5) else -2
    curve=[(16,17),(21,15),(24,12),(24+sway,7),(25+sway,5)]
    d.line(curve, fill=INK, width=5)
    d.line(curve, fill=MID, width=3)
    d.line([(23,11),(25,12)],fill=INK,width=2)
    d.point((25+sway,5),fill=CREAM)
    d.polygon([(8,17),(5,21+stride),(5,27+stride),(10,28+stride),(13,22),(17,22),(19,28-stride),(24,27-stride),(24,21-stride),(21,17)],fill=ORANGE,outline=INK)
    d.polygon([(8,22),(7,26+stride),(10,26+stride),(11,22)],fill=CREAM)
    d.polygon([(19,22),(19,26-stride),(22,26-stride),(22,22)],fill=CREAM)
    if away:
        d.polygon([(6,17),(7,10+hop),(11,7+hop),(19,7+hop),(23,10+hop),(24,16),(22,23),(7,23)],fill=ORANGE,outline=INK)
        d.polygon([(10,9+hop),(8,6+hop),(9,3+hop),(12,3+hop),(13,7+hop),(18,7+hop),(20,3+hop),(23,4+hop),(23,8+hop),(20,12+hop),(11,12+hop)],fill=GOLD,outline=INK)
        d.line([(9,12),(12,13),(11,15),(7,15)],fill=INK,width=2)
        d.line([(20,12),(17,13),(18,15),(23,15)],fill=INK,width=2)
        d.line([(10,18),(15,17),(20,18)],fill=INK,width=2)
        d.line([(12,21),(15,20),(20,21)],fill=DEEP,width=2)
    else:
        d.polygon([(5,15),(7,9+hop),(11,6),(18,6),(22,9+hop),(24,15),(20,24),(9,24)],fill=ORANGE,outline=INK)
        d.polygon([(5,13+hop),(6,9+hop),(10,8+hop),(12,12+hop)],fill=GOLD,outline=INK)
        d.polygon([(17,12+hop),(19,8+hop),(23,9+hop),(24,13+hop)],fill=GOLD,outline=INK)
        d.polygon([(8,17+hop),(13,15+hop),(16,15+hop),(21,17+hop),(21,21+hop),(18,23+hop),(11,23+hop),(8,21+hop)],fill=WHITE,outline=INK)
        d.polygon([(11,11+hop),(15,9+hop),(19,11+hop),(17,13+hop),(13,13+hop)],fill=GOLD)
        d.line([(15,11+hop),(15,14+hop)],fill=INK,width=2)
        d.point((11,16+hop),fill=INK)
        d.point((18,16+hop),fill=INK)
        d.line([(6,15+hop),(9,16+hop)],fill=INK)
        d.line([(23,15+hop),(20,16+hop)],fill=INK)
        d.polygon([(13,18+hop),(16,18+hop),(15,20+hop),(14,20+hop)],fill=INK)
        d.line([(12,21+hop),(17,21+hop)],fill=INK,width=2 if pounce else 1)
    return im


def tiger(row, pose):
    if row in (1, 2):
        animal = tiger_side(pose)
        return animal.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if row == 1 else animal
    return tiger_vertical(pose, row == 3)


def single(dancer, row, pose):
    canvas = Image.new('RGBA', (96, 96))

    def put(im, x, foot, w, h):
        im = im.crop(im.getchannel('A').getbbox())
        im.thumbnail((w, h), Image.Resampling.NEAREST)
        left = min(96-im.width, max(0, x-im.width//2))
        canvas.alpha_composite(im,(left,foot-im.height))

    side = -1 if row == 1 else 1 if row == 2 else 0
    strike = (-2, 4, 8, 2)[pose-4] if pose >= 4 else 0
    woman = uniform(dancer, KEEPER_PALETTE)
    animal = tiger(row,pose)
    # Nearest-neighbor enlargement gives the tiger the same pixel rhythm as the RAR figure.
    animal=animal.resize((animal.width*3//2,animal.height*3//2),Image.Resampling.NEAREST)
    person_x = 48 - side*17 if side else 34
    tiger_x = 48 + side*(18+strike) if side else (62 if row == 0 else 60)
    if row == 3:
        put(animal,tiger_x,73-strike//2,49,45)
        put(woman,person_x,83,45,67)
    else:
        put(woman,person_x,80,45,67)
        put(animal,tiger_x,87+strike//3 if row == 0 else 87,55,44)
    return canvas


def build(archive, output):
    ensure(archive.is_file() and archive.stat().st_size < 3_000_000, '素材文件不存在或太大')
    ensure(hashlib.sha256(archive.read_bytes()).hexdigest() == EXPECTED, '不是已审核的用户素材包')
    original = exact_png(archive, f'{PREFIX}/NPC/舞女/舞女.png', list_pngs(archive), (192,256))
    out = Image.new('RGBA', (8*96,4*96))
    for row in range(4):
        for pose, gait in enumerate((1,3,0,2,3,0,2,1)):
            # 驯兽者在后方指挥；攻击的主动作交给新绘制的虎，不照搬舞具挥圈。
            body = frame(original,48,gait,row,8)
            out.paste(single(body,row,pose),(pose*96,row*96))
    ensure(not output.is_symlink(), '不向符号链接写入')
    out.save(output, 'PNG', optimize=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('archive',type=Path)
    cli.add_argument('output',type=Path)
    args=cli.parse_args()
    build(args.archive,args.output)
