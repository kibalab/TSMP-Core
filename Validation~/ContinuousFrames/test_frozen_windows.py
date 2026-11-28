"""Offline regression tests for callback clocks and empty performance windows."""
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


def load_script(name):
    path = Path(__file__).with_name(name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


audit = load_script("Audit-Frozen")
compare = load_script("Compare-Frozen")


class FrozenWindows(unittest.TestCase):
    def test_clock_order_and_window_edges(self):
        for invalid in (["1", "0"], ["0", "nan"], ["inf"]):
            with self.subTest(invalid=invalid), self.assertRaises(AssertionError):
                audit.ordered_times([{"stamp": v} for v in invalid], "stamp", "fixture")
        self.assertEqual(audit.ordered_times([{"stamp": "1"}]*2, "stamp", "fixture"), [1, 1])
        self.assertEqual(audit.application_window([1, 1.5, 2], 1, 2), (2, 500))
        self.assertEqual(audit.application_window([2], 1, 2), (0, 1000))

    def test_zero_delivery_is_reported_by_cli(self):
        for empty in ({"B"}, {"A"}, {"A", "B"}):
            with self.subTest(empty=empty), tempfile.TemporaryDirectory() as folder:
                path = Path(folder)
                blocks = []
                for index,side in enumerate("ABBA"):
                    idle = side in empty
                    case = f"block-{index}"
                    count = 0 if idle else 30
                    blocks.append(dict(case=case, side=side, frames=60, preciseAppliedWindow=count,
                        appliedWindow=count, applyHz=count, cpuP95Ms=0 if idle else .5,
                        cpuTotalMs=0 if idle else 15, cpuPerApplicationMs=None if idle else .5,
                        longestGapMs=1000 if idle else 34))
                    (path/(case+"-show.csv")).write_text("beginSeconds,endSeconds\n2,3\n", encoding="utf8")
                (path/"audit.json").write_text(json.dumps({"audit":"PASS","blocks":blocks}), encoding="utf8")
                result = subprocess.run([sys.executable, "-B", compare.__file__, str(path), "--require-qualified"],
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 2, result.stderr)
                report=json.loads((path/"performance-gate.json").read_text(encoding="utf8"))
                self.assertEqual(report["decision"], "HOLD")
                self.assertFalse(report["cpuComparisonAvailable"])
                self.assertFalse(report["serviceTargetMet"])
                self.assertEqual(report["pairedCpuPerApplicationBminusA"], [None,None])
                for side in empty:
                    self.assertIsNone(report["aggregateCpuPerApplication"+side])
                self.assertFalse(compare.control_is_stable({"blocks":blocks},report))


if __name__=="__main__":
    unittest.main()
