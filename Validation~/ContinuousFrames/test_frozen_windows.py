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

    def test_rpc_timeline_checks_causality_and_drain(self):
        pubs = [{"sentSeconds": 1.0, "publishedSeconds": 1.2}]
        attempts = [{"eventId": 1, "publicationId": 1, "timeSeconds": 1.1, "accepted": "True"}]
        wire = [{"eventId": 1, "frameIndex": 1, "timeSeconds": 1.19},
                {"eventId": 1, "frameIndex": 2, "timeSeconds": 1.25}]
        receipts = [{"eventId": 1, "timeSeconds": 1.2}]
        audit.check_rpc_timeline("fixture", pubs, attempts, wire, receipts)
        for records, index, field, value in ((attempts, 0, "timeSeconds", 0.9), (attempts, 0, "accepted", "False"),
                (wire, 0, "timeSeconds", 1.05), (wire, 1, "frameIndex", 99), (receipts, 0, "timeSeconds", 1.15)):
            with self.subTest(field=field, value=value):
                original = records[index][field]
                records[index][field] = value
                with self.assertRaises(AssertionError):
                    audit.check_rpc_timeline("fixture", pubs, attempts, wire, receipts)
                records[index][field] = original

    def test_normal_show_rpc_sequence_and_repeat_frames(self):
        pubs = [{"sentSeconds": i, "publishedSeconds": i + 0.2} for i in range(1, 7)]
        attempts = [{"eventId": event, "publicationId": frame, "timeSeconds": frame + 0.05, "accepted": "True"}
                    for event, frame in [(1, 1), (2, 4)]]
        wire = [{"eventId": event, "frameIndex": frame, "timeSeconds": frame + 0.1}
                for event, frame in [(1, 1), (1, 2), (2, 4), (2, 5)]]
        receipts = [{"eventId": 1, "timeSeconds": 5.2}, {"eventId": 2, "timeSeconds": 6.2}]
        def verify():
            audit.check_rpc_schedule("fixture", attempts, wire, receipts, 2)

        verify()
        wire[1].update(frameIndex=3, timeSeconds=3.1)
        with self.assertRaisesRegex(AssertionError, "repeat frame"):
            verify()
        wire[1].update(frameIndex=2, timeSeconds=2.1)
        receipts[0]["eventId"], receipts[1]["eventId"] = 2, 1
        with self.assertRaisesRegex(AssertionError, "receipt sequence"):
            verify()
        receipts[0]["eventId"], receipts[1]["eventId"] = 1, 2
        for row in [attempts[0], wire[0], wire[1], receipts[0]]:
            row["eventId"] = 10
        with self.assertRaisesRegex(AssertionError, "scheduled RPC ID"):
            verify()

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
