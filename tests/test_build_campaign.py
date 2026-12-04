"""战场人物与相邻事件必须覆盖原版记录，不能因参考包缺少模板而悄悄丢失。"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("battle_stage_source", ROOT / "tools/build_stages.py")
source = importlib.util.module_from_spec(spec)
spec.loader.exec_module(source)


class BattleGenerationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.game = json.loads((ROOT / "src/data/game.json").read_text(encoding="utf-8"))
        cls.scenarios = source.load_scenarios()
        cls.officers = source.officer_of()

    def test_original_inventory_reaches_every_officer_and_scripted_unit(self):
        by_name = {p["name"]: p for p in self.game["persons"].values()}
        by_officer = {key: self.game["persons"][str(pid)] for pid, key in self.officers.items()}
        for key, officer in self.game["officers"].items():
            self.assertEqual(officer["items"], by_officer.get(key, {}).get("items", []), key)
        for bid, battle in self.game["battles"].items():
            for unit in battle["units"] + [u for group in battle["groups"].values() for u in group]:
                if unit["name"] in by_name:
                    self.assertEqual(unit["items"], by_name[unit["name"]]["items"], f"{bid} {unit['key']}")

    def test_all_original_equipment_has_a_carrier_or_reward(self):
        specs = json.loads((ROOT / "src/data/items.json").read_text())["items"]
        obtained = {item for officer in self.game["officers"].values() for item in officer["items"]}
        obtained.update(self.game["items"][step["id"]] for step in self.game["steps"] if step["t"] == "item")
        for battle in self.game["battles"].values():
            obtained.update(item for unit in battle["units"] + [u for group in battle["groups"].values() for u in group]
                            for item in unit["items"])
            obtained.update(treasure["item"] for treasure in battle["treasures"])
            obtained.update(action["item"] if isinstance(action["item"], int) else self.game["items"][action["item"]]
                            for event in battle["events"] for action in event["actions"] if action["op"] == "item")
        self.assertEqual([(i, spec["name"]) for i, spec in specs.items()
                          if spec["kind"] != "consumable" and int(i) not in obtained], [])

    def test_all_original_contact_records_have_battle_events(self):
        checked = 0
        for bid, battle in self.game["battles"].items():
            header = (ROOT / "original/pack/battles" / f"{bid}.toml").read_text(encoding="utf-8").splitlines()[0]
            chapter, scene, block = map(int, re.search(r"SNR(\d+)D.R3 scene (\d+) block (\d+)", header).groups())
            original = next(b for b in self.scenarios[chapter]["scenes"][scene]["blocks"] if b["index"] == block)
            # 长坂坡由一份原始剧本拆成两关，赵云单挑夏侯恩属于第二关。
            target = self.game["battles"]["c2_s3_b7_2"] if bid == "c2_s3_b7" else battle
            pairs = {(e["trigger"].get("a"), e["trigger"].get("b")) for e in target["events"]
                     if e["trigger"]["type"] == "adjacent"}
            for record in original["records"]:
                trigger = record["trigger"]
                if trigger["kind_name"] != "unit_contact":
                    continue
                args = trigger["args"]
                people = [args[0] | args[1] << 8, args[2] | args[3] << 8]
                pair = tuple(None if pid == 1024 else self.officers.get(pid, f"person_{pid}") for pid in people)
                self.assertIn(pair, pairs, f"{bid} record {record['index']}")
                checked += 1
        self.assertEqual(checked, 114)

    def test_opening_allegiance_changes_are_kept_for_scripted_units(self):
        for bid, battle in self.game["battles"].items():
            chapter, scene, block = map(int, re.match(r"c(\d+)_s(\d+)_b(\d+)", bid).groups())
            original = next(b for b in self.scenarios[chapter]["scenes"][scene]["blocks"] if b["index"] == block)
            units = battle["units"] + [u for group in battle["groups"].values() for u in group]
            for command in original["records"][0]["code"]:
                args = {a["name"]: a["value"] for a in command.get("args", [])}
                if command["mnemonic"] != "set_allegiance" or args["army"] != 0:
                    continue
                key = self.officers.get(args["person"], f"person_{args['person']}")
                for unit in units:
                    if unit["key"] == key:
                        self.assertEqual(unit["side"], "player", f"{bid} {key}")

    def test_area_events_keep_the_original_rectangle(self):
        checked = 0
        for bid, battle in self.game["battles"].items():
            header = (ROOT / "original/pack/battles" / f"{bid}.toml").read_text(encoding="utf-8").splitlines()[0]
            chapter, scene, block = map(int, re.search(r"SNR(\d+)D.R3 scene (\d+) block (\d+)", header).groups())
            original = next(b for b in self.scenarios[chapter]["scenes"][scene]["blocks"] if b["index"] == block)
            for event in battle["events"]:
                trigger = event["trigger"]
                if trigger["type"] != "reach":
                    continue
                records = [r for r in original["records"] if r["trigger"]["kind_name"] == "unit_in_area"
                           and r["trigger"]["args"][2:4] == trigger["pos"][::-1]]
                for record in records:
                    args = record["trigger"]["args"]
                    self.assertEqual(trigger.get("area"), [args[3], args[2], args[5], args[4]], bid)
                checked += bool(records)
        self.assertEqual(checked, 35)


if __name__ == "__main__":
    unittest.main()
