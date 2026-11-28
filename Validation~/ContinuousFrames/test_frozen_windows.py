"""Offline regression tests for callback clocks and empty performance windows."""
import importlib.util
import json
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
    def test_cached_pass_cannot_replace_source_trace(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            (root/"audit.json").write_text('{"audit":"PASS","blocks":[]}', encoding="utf8")
            output=root/"performance-gate.json"
            output.write_text('{"decision":"NO_REGRESSION_OBSERVED"}', encoding="utf8")
            with self.assertRaises(AssertionError), compare.record_invalid_evidence(output):
                compare.load_audit(root)
            self.assertEqual(json.loads(output.read_text(encoding="utf8"))["decision"], "INVALID_EVIDENCE")

    def test_clock_order_and_window_edges(self):
        for invalid in (["1", "0"], ["0", "nan"], ["inf"]):
            with self.subTest(invalid=invalid), self.assertRaises(AssertionError):
                audit.ordered_times([{"stamp": v} for v in invalid], "stamp", "fixture")
        self.assertEqual(audit.ordered_times([{"stamp": "1"}]*2, "stamp", "fixture"), [1, 1])
        self.assertEqual(audit.application_window([1, 1.5, 2], 1, 2), (2, 500))
        self.assertEqual(audit.application_window([2], 1, 2), (0, 1000))

    def test_zero_delivery_cannot_qualify(self):
        for empty in ({"B"}, {"A"}, {"A", "B"}):
            with self.subTest(empty=empty):
                blocks = []
                for index,side in enumerate("ABBA"):
                    idle = side in empty
                    case = f"block-{index}"
                    count = 0 if idle else 30
                    blocks.append(dict(case=case, side=side, frames=60, observationSeconds=1,
                        appliedWindow=count, applyHz=count, cpuP95Ms=0 if idle else .5,
                        cpuTotalMs=0 if idle else 15, cpuPerApplicationMs=None if idle else .5,
                        longestGapMs=1000 if idle else 34))
                compare.controls({"blocks":blocks})
                report=compare.evaluate({"blocks":blocks})
                self.assertEqual(compare.strict_exit_code(report), 2)
                self.assertEqual(report["decision"], "HOLD")
                self.assertFalse(report["cpuComparisonAvailable"])
                self.assertFalse(report["serviceTargetMet"])
                self.assertEqual(report["pairedCpuPerApplicationBminusA"], [None,None])
                for side in empty:
                    self.assertIsNone(report["aggregateCpuPerApplication"+side])
                self.assertFalse(compare.control_is_stable({"blocks":blocks},report))


if __name__=="__main__":
    unittest.main()
