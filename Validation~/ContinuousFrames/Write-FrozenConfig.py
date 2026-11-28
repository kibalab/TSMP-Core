"""Record the experiment assigned by the launcher and verify the staged assets."""
import argparse
import csv
import hashlib
import json
from pathlib import Path


def file_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def project_versions(project):
    manifest = project / "Packages/manifest.json"
    dependencies = json.loads(manifest.read_text(encoding="utf-8-sig"))["dependencies"]
    sdk = {}
    for package in ("com.vrchat.base", "com.vrchat.worlds"):
        candidates = [project / "Packages" / package]
        reference = dependencies.get(package, "")
        if reference.startswith("file:"):
            candidates.append(manifest.parent / reference[5:])
        if reference and not reference.startswith("file:"):
            candidates.append(project / "Library/PackageCache" / (package + "@" + reference))
        for folder in candidates:
            package_file = folder / "package.json"
            if package_file.is_file():
                sdk[package] = json.loads(package_file.read_text(encoding="utf-8-sig"))["version"]
                break
        else:
            sdk[package] = None
    version_file = project / "ProjectSettings/ProjectVersion.txt"
    return {"unity": version_file.read_text(encoding="utf-8-sig").splitlines()[0].split(": ", 1)[1], "sdk": sdk}


def record(args):
    program = "TSMPCodecRGB16" if args.codec == 1 else "TSMPCodecLuma4"
    bytecode = {}
    staged = {}
    for variant in ("A", "B"):
        export = args.exports / variant
        with (export / "manifest.csv").open(encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.DictReader(handle))
        staged[variant] = {}
        for row in rows:
            name = row["program"]
            asset = name + ".asset"
            digest = file_hash(export / asset)
            if file_hash(args.staged / variant / asset) != digest:
                raise ValueError(f"Different staged program: {variant}/{asset}")
            staged[variant][name] = digest
            if name == program:
                bytecode[variant] = row["bytecodeSha256"]
    config = {
        "mode": args.mode, "codec": "RGB16" if args.codec else "Luma4",
        "bits": [args.bits, args.bits, 4] if args.codec else None,
        "blocks": args.blocks, "observationSeconds": args.seconds, "warmupSeconds": args.warmup,
        "workload": args.workload, "pinnedLogicalCore": args.core,
        "senderTiming": args.sender == 1, "phaseTiming": args.phases == 1,
        "rawSenderCallSamplesExpected": bool(args.sender and args.phases),
        "preciseCallbacks": args.precise == 1, "baselineProgramSha256": bytecode["A"],
        "candidateProgramSha256": bytecode["B"], "measuredProgramA": bytecode["A"],
        "measuredProgramB": bytecode["A" if args.mode == "AA" else "B"],
        "stagedAssetSha256": staged,
        "identitySource": "Exported bytecode manifest, verified staged files and FrozenUdonComparison.Load selection. These hashes describe the configured input.",
    }
    if args.baseline_project:
        candidate_project = args.staged.resolve().parents[1]
        config["projectVersions"] = {
            "baseline": project_versions(args.baseline_project),
            "candidate": project_versions(candidate_project),
        }
    (args.output / "run-config.json").write_text(json.dumps(config, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for key in ("output", "exports", "staged"):
        parser.add_argument(key, type=Path)
    parser.add_argument("mode", choices=["AA", "AB"])
    parser.add_argument("workload")
    for key in ("codec", "bits", "blocks", "seconds", "warmup", "core", "sender", "phases", "precise"):
        parser.add_argument(key, type=int)
    parser.add_argument("--baseline-project", type=Path)
    record(parser.parse_args())
