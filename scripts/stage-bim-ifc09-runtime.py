"""Assemble the local-only Windows OCCT candidate from the reviewed Python base and pinned wheels."""

import argparse
import base64
import csv
import hashlib
import io
import json
from pathlib import Path
import zipfile


RECEIPT = "BIM-RUNTIME-RECEIPT.json"
DEPENDENCIES = "DEPENDENCY-BASE-MANIFEST.json"
SITE = "python/Lib/site-packages"
IFC4X1 = {
    f"ifcopenshell/ifcopenshell_{plugin}_ifc4x1.dll"
    for plugin in ("parse_schema", "geometry_mapping", "geometry_writer", "document_json", "document_xml")
}


def checked(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"SHA-256 mismatch: {path.name}")
    return data


def include(name):
    if name in {"ifcopenshell/python313.dll", "ifcopenshell/manifold.dll"}:
        return False
    if name.startswith("ifcopenshell/ifcopenshell_geometry_"):
        return name.endswith("_kernel_opencascade.dll") or name.startswith((
            "ifcopenshell/ifcopenshell_geometry_mapping_", "ifcopenshell/ifcopenshell_geometry_writer_",
            "ifcopenshell/ifcopenshell_geometry_tree_opencascade_"))
    return True


def stage(base, materials, output):
    pins = json.loads(Path(__file__).with_name("bim-ifc09.pins.json").read_bytes())
    base_hash = json.loads(Path(__file__).with_name("bim-public-pins.json").read_bytes())["runtimeReceiptSha256"]
    original = json.loads(checked(base / RECEIPT, base_hash))
    hashes = {entry["path"]: entry["sha256"] for entry in original["files"]}
    dependencies = json.loads(checked(base / DEPENDENCIES, hashes[DEPENDENCIES]))
    wheels = {key: checked(materials / item["url"].split("/")[-1], item["sha256"])
              for key, item in pins["wheels"].items()}
    output.mkdir(parents=True, exist_ok=False)
    files = []

    def write(name, data):
        path = (output / name).resolve()
        if not path.is_relative_to(output):
            raise ValueError(f"Path escaped runtime: {name}")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stream:
            stream.write(data)
        files.append({"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})

    # Reuse only the embedded interpreter, Python dependencies, MSVC runtime and notices.
    keep = {item["path"] for item in dependencies["files"]} | {DEPENDENCIES, "python/msvcp140.dll"}
    for name, digest in hashes.items():
        if name in keep or name.startswith(("licenses/python/", "licenses/native/vc14_runtime/",
                "licenses/native/ifcopenshell/licenses/", "licenses/native/libboost-headers/licenses/",
                "licenses/native/occt/licenses/")):
            write(name, checked(base / name, digest))

    # post1 split the geometry backends into plugins and dropped IFC4X1 from the wheel.
    # Preserve that schema with just its five 0.9.0 plugins. Keep the post1 core and bindings.
    record = io.StringIO(newline="")
    rows = csv.writer(record)
    record_name = f"ifcopenshell-{pins['ifcopenshellVersion']}.dist-info/RECORD"
    for key, data in wheels.items():
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            for name in sorted(IFC4X1 if key == "ifc4x1" else archive.namelist()):
                if name.endswith("/") or name == record_name or not include(name):
                    continue
                payload = archive.read(name)
                write(f"{SITE}/{name}", payload)
                if key != "pyparsing":
                    digest = base64.urlsafe_b64encode(hashlib.sha256(payload).digest()).decode().rstrip("=")
                    rows.writerow([name, "sha256=" + digest, len(payload)])
    rows.writerow([record_name, "", ""])
    write(f"{SITE}/{record_name}", record.getvalue().encode())
    write("RUNTIME-NOTICE.md", (
        "# Windows BIM engine for local validation only\n\n"
        "IfcOpenShell 0.9.0.post1 uses the Open CASCADE geometry plugin. The IFC4X1 plugins "
        "come from 0.9.0. The original embedded Python distribution supplies CPython and MSVC. "
        "Wheel checksums and upstream versions are in BIM-RUNTIME-RECEIPT.json. "
        "Native dependency review and matching source materials are pending for this build. "
        "The 0.8.5 public source archive does not cover this runtime.\n"
    ).encode())
    receipt = {"schemaVersion": 1, "platform": original["platform"], "pythonVersion": original["pythonVersion"],
               "baseReceiptSha256": base_hash, "redistribution": "local-validation-only",
               "geometryKernel": "opencascade", **pins, "ifc4x1Plugins": sorted(IFC4X1),
               "files": sorted(files, key=lambda item: item["path"])}
    (output / RECEIPT).write_bytes((json.dumps(receipt, indent=2) + "\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True)
    parser.add_argument("--materials", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    stage(args.base.resolve(strict=True), args.materials.resolve(strict=True), args.output.resolve())
