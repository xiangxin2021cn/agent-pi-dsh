"""Stage the OCCT Windows IFC binding in a new local validation runtime."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess


SOURCE_TAG = "ifcopenshell-python-0.8.5"
SOURCE_SHA256 = "185b97d79c800603685c60abd1497df242050dbb117dcaccbaebdec0cdf25dd5"
SWIG_PATCH = "ifcopenshell-0.8.5-swig-opaque-coordinate.patch"
FLAGS = {
    "WITH_CGAL": "OFF",
    "WITH_OPENCASCADE": "ON",
    "BUILD_IFCPYTHON": "ON",
    "BUILD_IFCGEOM": "ON",
    "HDF5_SUPPORT": "ON",
    "GLTF_SUPPORT": "ON",
    "IFCXML_SUPPORT": "ON",
    "SCHEMA_VERSIONS": "2x3;4;4x1;4x3_add2",
}
IFC_PACKAGE = "python/Lib/site-packages/ifcopenshell"
NATIVE_BINDING = "_ifcopenshell_wrapper.cp313-win_amd64.pyd"
SWIG_BINDING = "ifcopenshell_wrapper.py"
RECEIPT = "BIM-RUNTIME-RECEIPT.json"
MANIFEST = "IFC-NATIVE-MANIFEST.json"
NOTICE = "RUNTIME-NOTICE.md"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def stage(source, build, output, dumpbin):
    original = load_json(source / RECEIPT)
    if original["platform"] != "win32-x64" or original["ifcopenshellVersion"] != "0.8.5":
        raise ValueError("Expected the reviewed Windows x64 IfcOpenShell 0.8.5 base")
    flags = {}
    for line in (build / "CMakeCache.txt").read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and ":" in key:
            flags[key.split(":", 1)[0]] = value
    for flag, value in FLAGS.items():
        if flags.get(flag) != value:
            raise ValueError(f"Unexpected IfcOpenShell CMake option {flag}: {flags.get(flag)}")

    replacements = {
        f"{IFC_PACKAGE}/{name}": build / "ifcwrap" / name
        for name in (NATIVE_BINDING, SWIG_BINDING)
    }
    for path in replacements.values():
        if not path.is_file() or path.stat().st_size == 0:
            raise ValueError(f"Missing native build output: {path}")

    manifest = load_json(source / MANIFEST)
    removed_components = {"cgal-cpp", "gmp", "mpfr", "libgcc"}
    removed = set()
    components = []
    for component in manifest["components"]:
        if component["name"] in removed_components:
            removed.update(component["runtimePaths"])
            continue
        if component["name"] == "ifcopenshell":
            component["basePythonPackageSha256"] = component.pop("packageSha256")
            component["geometryKernel"] = "opencascade"
        components.append(component)
    manifest["components"] = components
    manifest["supplementalLicenses"] = [
        item for item in manifest["supplementalLicenses"] if item["component"] not in removed_components
    ]
    manifest["basePackageBuild"] = manifest.pop("packageBuild")
    manifest["status"] = "local-validation-only"
    manifest["stagingRecipe"] = Path(__file__).name
    removed_prefixes = tuple(f"licenses/native/{name}/" for name in removed_components)
    binding_path = f"{IFC_PACKAGE}/{NATIVE_BINDING}"
    binding = replacements[binding_path]
    dependencies = subprocess.run(
        [str(dumpbin), "/nologo", "/dependents", str(binding)],
        capture_output=True, check=True, text=True, errors="replace",
    )
    imports = re.findall(r"^[ \t]+([^\s]+\.dll)[ \t]*$", dependencies.stdout, re.I | re.M)
    if "python313.dll" not in {name.lower() for name in imports}:
        raise ValueError("Unable to read the built CPython extension's PE imports")
    runtime_libraries = {
        Path(entry["path"]).name.lower() for entry in original["files"]
        if Path(entry["path"]).parent.as_posix() == "python" and entry["path"] not in removed
    }
    system_imports = {name.lower() for name in manifest["systemImports"]}
    unknown = set(name.lower() for name in imports) - runtime_libraries - system_imports
    if unknown:
        raise ValueError(f"Built IFC extension depends on unstaged libraries: {sorted(unknown)}")
    manifest["nativeFiles"] = [
        file for file in manifest["nativeFiles"] if file["path"] not in removed and file["path"] != binding_path
    ]
    manifest["nativeFiles"].append({
        "component": "ifcopenshell", "path": binding_path, "bytes": binding.stat().st_size,
        "sha256": sha256(binding), "imports": imports,
    })

    output.mkdir(parents=True, exist_ok=False)
    for entry in original["files"]:
        relative = entry["path"]
        if relative in removed or relative.startswith(removed_prefixes) or relative in {MANIFEST, NOTICE}:
            continue
        input_file = (source / relative).resolve(strict=True)
        destination = (output / relative).resolve()
        if not input_file.is_relative_to(source) or not destination.is_relative_to(output):
            raise ValueError(f"Runtime file escaped its root: {relative}")
        if sha256(input_file) != entry["sha256"]:
            raise ValueError(f"Base runtime file differs from its receipt: {relative}")
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(replacements.get(relative, input_file), destination)

    patch_path = f"licenses/native/ifcopenshell/recipe/{SWIG_PATCH}"
    shutil.copyfile(Path(__file__).parent / "patches" / SWIG_PATCH, output / patch_path)
    write_json(output / MANIFEST, manifest)
    (output / NOTICE).write_text(
        "# Windows IFC runtime for local validation\n\n"
        "This runtime keeps the reviewed Python modules and Open CASCADE libraries. "
        "Its IfcOpenShell C++ extension and Python SWIG wrapper were rebuilt with "
        "Open CASCADE enabled and CGAL disabled.\n\n"
        f"The IfcOpenShell source archive for tag `{SOURCE_TAG}` has SHA-256 `{SOURCE_SHA256}`.\n\n"
        "The historical conda recipes describe the input runtime. The local "
        "binding build options and output checksums are in BIM-RUNTIME-RECEIPT.json.\n",
        encoding="utf-8",
    )
    original.pop("sourceArchive", None)
    original["redistribution"] = "local-validation-only"
    original["geometryKernel"] = "opencascade"
    original["bindingBuild"] = {
        "sourceTag": SOURCE_TAG,
        "sourceUrl": f"https://github.com/IfcOpenShell/IfcOpenShell/archive/refs/tags/{SOURCE_TAG}.tar.gz",
        "sourceSha256": SOURCE_SHA256,
        "sourcePatch": {"path": patch_path, "sha256": sha256(output / patch_path)},
        "cmake": FLAGS,
    }
    original["components"] = [
        component for component in original["components"] if component["name"] not in removed_components
    ]
    for component in original["components"]:
        if component["name"] == "ifcopenshell":
            component["basePythonPackageSha256"] = component.pop("packageSha256")
            component["bindingSha256"] = sha256(output / IFC_PACKAGE / NATIVE_BINDING)
    original["files"] = [
        {"path": path.relative_to(output).as_posix(), "bytes": path.stat().st_size, "sha256": sha256(path)}
        for path in sorted(output.rglob("*")) if path.is_file()
    ]
    write_json(output / RECEIPT, original)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True)
    parser.add_argument("--build", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--dumpbin", type=Path, required=True)
    arguments = parser.parse_args()
    stage(
        arguments.base.resolve(strict=True), arguments.build.resolve(strict=True),
        arguments.output.resolve(), arguments.dumpbin.resolve(strict=True),
    )
