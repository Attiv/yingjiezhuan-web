"""Read-only cross-check for the local Traditional Chinese DOS release.

From repository root: python3 -B scripts/audit-dos.py <DOS game directory>.
Outputs comparisons, never extracts or edits original game resources.
LS11 and SNR field reference: https://www.xycq.org.cn/forum/thread-239493-1-1.html
"""
import hashlib
import json
import re
import struct
import sys
from pathlib import Path
if len(sys.argv) != 2:
    raise SystemExit('Usage: python3 scripts/audit-dos.py <DOS game directory>')
root = Path(sys.argv[1])
if not __debug__:
    raise RuntimeError('This check requires Python assertions. Disable -O.')
g=json.loads(Path('src/data/game.json').read_text())
t=json.loads(Path('src/data/tables.json').read_text())
people=g['persons']

# LS11 sections contain either literal bytes or backwards references.

def readsec(b, idx):
    size, raw, p = struct.unpack_from('>III', b, 272 + idx * 12)
    if raw == size:
        return b[p:p + size]
    stream = iter(''.join((format(x, '08b') for x in b[p:p + size])))

    def num():
        n = 1
        while next(stream) == '1':
            n += 1
        return (1 << n) - 2 + int(''.join((next(stream) for _ in range(n))), 2)
    a = bytearray()
    while len(a) < raw:
        v = num()
        if v < 256:
            a.append(b[16 + v])
        else:
            k = v - 256
            assert 0 < k <= len(a)
            for i in range(num() + 3):
                a.append(a[-k])
    assert len(a) == raw
    return bytes(a)

w=lambda b,i:int.from_bytes(b[i:i+2],'little')

def blocks(sec):
    offsets = list(struct.unpack_from('<' + 'H' * (w(sec, 0) // 2), sec))
    assert offsets[-1] == 65535
    offsets[-1] = len(sec)
    return [sec[a:b] for a, b in zip(offsets, offsets[1:])]

sections={}
for c in range(5):
 b=(root/f'SNR{c}D.R3').read_bytes()
 for s in range(12):
  if not any(b[272+s*12:276+s*12]):break
  sections[c,s]=blocks(readsec(b,s))

def groups(b):
    j = 0
    gs = []
    while b[j] != 255:
        gs.append(b[j:j + 10])
        j += 10
    return [(list(x[:8]), b[w(x, 8):w(gs[i + 1], 8) if i + 1 < len(gs) else len(b)]) for i, x in enumerate(gs)]


def lvl(id):
    c, s, n = map(int, re.match('c(\\d+)_s(\\d+)_b(\\d+)', id).groups())
    return groups(sections[c, s][n])


# SNR command 22 00 holds a 30-entry army. Filter spurious opcode matches.

def armies(id):
    out = []
    for i, (h, d) in enumerate(lvl(id)):
        if h[0] != 0:
            continue
        for a in range(len(d) - 391):
            if d[a:a + 2] != b'"\x00':
                continue
            rows = [list(d[a + 2 + k * 13:a + 2 + (k + 1) * 13]) for k in range(30) if w(d, a + 2 + k * 13) != 65535]
            if all((w(bytes(u), 0) < 384 for u in rows)):
                out.append((i, rows))
    return out


def enemies(b):
    return [u for u in b['units'] + sum(b['groups'].values(), []) if u['side'] == 'enemy']


def dosarmy(id):
    rows = armies(id)[int(id.endswith('_2') or id.endswith('_f133'))][1]
    return [r for r in rows if not r[4] or id.endswith('_f218')]



def deploys(sec):
    for si, block in enumerate(sec):
        for i in range(len(block) - 281):
            if block[i] != 3 or block[i + 1] > 1 or block[i + 2] < 5 or (block[i + 2] > 100):
                continue
            rs = [block[j:j + 9] for j in range(i + 12, i + 282, 9) if w(block, j) != 65535]
            if rs and all(((w(r, 0) < 384 or w(r, 0) == 1024) and r[4] == 1 for r in rs)):
                yield (si, i, block[i + 2], [(w(r, 0), r[2], r[3], r[8]) for r in rs])


# SNR 03 deployment blocks are not necessarily in the same order as battles.
# The two Changban I setups agree, Wan II has a 30-turn and a 50-turn setup.
deploy_index={
 (0,0):'5 7', (1,0):'4 6 11 13 15', (1,1):'3 5 7', (1,2):'3 4 5 12',
 (1,3):'1 2 4', (1,4):'13 15', (2,0):'8 9 11 16', (2,1):'7 16',
 (2,3):'3 2 6 7 - 7_2', (3,0):'2 8 9 10 13', (3,1):'5',
 (3,2):'6 10 14 16', (3,3):'2 2_2 4 6 8 10 12 14', (3,4):'0 4 6',
 (4,0):'5 7 8 10 - 11', (4,1):'2 2_f38 3 3_f38 6 5 - 7', (4,2):'2 3 4'
}
positions={}
for (c,s),ids in deploy_index.items():
    deploy=list(deploys(sections[c,s]))
    assert len(ids.split())==len(deploy)
    for suffix,(_,_,turns,rows) in zip(ids.split(),deploy):
        if suffix=='-':continue
        positions[f'c{c}_s{s}_b{suffix}']=[[x,y,people[str(uid)]['name'] if uid!=1024 else None]
                                    for uid,x,y,off in rows]
exe=(root/'MAIN.EXE').read_bytes()
assert hashlib.sha256(exe).hexdigest()=='45e0b40b34943b3dbf05266d5a5fbdbeb2d8498c85e5a4a98082a040420c1aa5'
offsets=dict(attackBase=228504,defenseBase=228524,troopBase=229208,troopGrowth=229228,
    move=238522,subtype=238590,range=238610,moveType=238630,terrainDef=238730,
    strategyCategory=239688,strategyMp=239724,weatherEnv=237598,moveCost=238650,
    cardinal=241294,diagonal=241262,extended=241278,strategyTerrain=240444,strategyLevel=239760)
for key,pos in offsets.items():
    v=t[key]
    flat=sum(v,[]) if isinstance(v[0],list) else v
    kind='h' if key in ('cardinal','diagonal','extended') else 'B'
    assert list(struct.unpack_from('<'+str(len(flat))+kind,exe,pos))==flat,key
bak=(root/'BAKDATA.R3').read_bytes()
for i in range(384):
    p=people[str(i)]
    a=4369+21*i
    b=12416+18*i
    assert [p['lead'],p['str'],p['int']]==list(bak[a:a+3]),i
    assert [p['cls'],p['level']]==list(bak[b+7:b+9]),i
    assert p['items']==[x for x in bak[b+10:b+18] if x!=255],i

# Match the DOS actor by identity and position, then check its independent attributes.
modes=struct.unpack_from('<7H',exe,0x3b10c)
result={}
cameos=[]
for key,battle in g['battles'].items():
    src=lvl(key)
    if key in ['c1_s0_b4','c3_s4_b0']:
        # The setup and event lists reside in consecutive blocks here.
        src=groups(sections[int(key[1]),int(key[4])][int(key[7])+1])
    if key=='c3_s3_b2':src=src[:6]  # second phase has its own treasure list
    rewards=set()
    for h,d in src:
        if h[0]==6 and w(bytes(h),2)==1024 and d[0]==33:
            if d[5]==27:rewards.add((h[5],h[4],d[6],0))
            elif d[5:7]==bytes([43,2]):rewards.add((h[5],h[4],None,w(d,7)))
    slots=dict(enumerate(enemies(battle),15))
    orders={}
    for row in dosarmy(key):
        uid=w(bytes(row),0)
        person=people[str(uid)]
        matches=[s for s,u in slots.items() if (u['x'],u['y'],u['name'])==(row[2],row[3],person['name'])]
        if len(matches)>1:matches=[s for s in matches if (s>=15+sum(u["side"]=="enemy" for u in battle["units"]))==bool(row[7])]
        if not matches:
            # Only accept an off-map actor shown and withdrawn within the same scripted sequence.
            assert row[7] and any(bytes([26,*row[:2]]) in d and bytes([24,*row[:2]]) in d
                         and d.index(bytes([26,*row[:2]]))<d.index(bytes([24,*row[:2]]))
                         for h,d in src if h[0]==7 or len(d)<391),(key,uid)
            cameos.append([key,uid])
            continue
        assert len(matches)==1,(key,uid)
        slot=matches[0]
        u=slots.pop(slot)
        assert [u['cls'],u['level']]==row[11:13],(key,uid)
        assert all(u[k]==person[k] for k in ('lead','str','int','items')),(key,uid)
        if row[8] in (4,6):assert u['goal']==row[9:11],(key,uid)
        if row[8] in (3,5):
            target=w(bytes(row),9)
            assert u['target']==('person_'+str(target)) or people[str(target)]['name']==g['officers'][u['target']]['name'],(key,uid)
        orders[slot]=modes[row[8]]
    assert not slots,(key,slots)
    contacts=src
    if key=='c3_s0_b2': contacts=src+lvl('c3_s0_b3')
    if key=='c3_s3_b2_2': contacts=src[6:]
    if key.startswith('c2_s3_b7'):
        split=next(i for i,(h,d) in enumerate(src) if h[:2]==[0,4])
        contacts=src[split:] if key.endswith('_2') else src[:split]
    pairs=[]
    for h,d in contacts:
        if h[0]!=4:continue
        a,b=w(bytes(h),2),w(bytes(h),4)
        # In Ye III the recruited Zhang Liao cannot be the enemy duel opponent.
        if key=='c4_s2_b4' and (a,b)==(1,79):
            assert d.startswith(bytes.fromhex('211001da00'))
            continue
        pairs.append([None if a==1024 else people[str(a)]['name'],people[str(b)]['name']])
    result[key]=dict(orders=orders,loot=sorted(rewards),contacts=pairs,
                  positions=positions[re.sub('_f(133|218)$','',key)])
# Test both stages, not just the first scene containing the two names.
events=lvl('c4_s1_b7')
for i in [4,9]:
    h,d=events[i]
    assert h[0]==4 and h[2:6]==[1,0,79,0] and d[:5]==bytes.fromhex('210801ad00')
    h,d=events[i+1]
    assert h[0]==6 and h[2:6]==[212,0,0,8] and bytes.fromhex('18d40014ad00') in d
opening=lvl('c1_s0_b15')[2][1]
assert all(bytes.fromhex(x) in opening for x in ('18e300','013500031001','0134000f1603'))
assert bytes.fromhex('1c7401051200') in lvl('c4_s0_b5')[6][1]
assert bytes.fromhex('1c130006100d') in lvl('c2_s1_b16')[14][1]
bad_text=[i for i in range(5) if (root/f'SNR{i}M.R3').read_bytes()[:2]!=struct.pack('<H',2*sum(c==i for c,s in sections))]
print(json.dumps(dict(battles=result,tables=len(offsets),persons=len(people),cameos=cameos,
                      invalidTextHeaders=bad_text)))
