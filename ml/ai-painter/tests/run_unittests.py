"""Run project unit tests, preserving per-process PyTorch settings for isolated suites."""

import os
from pathlib import Path
import subprocess
import sys
import unittest


TESTS = Path(__file__).resolve().parent
# These scripts set their CPU affinity and both Torch thread pools before unittest.main().
STANDALONE_PROFILE_TESTS = {
    "test_ecology_decode1_weight_training_profile_cpu.py",
    "test_ecology_terrain_detail_weight_training_profile_cpu.py",
}


def test_ids(suite):
    for test in suite:
        if isinstance(test, unittest.TestSuite):
            yield from test_ids(test)
        else:
            yield test.id()


class ProjectLoader(unittest.TestLoader):
    def __init__(self):
        super().__init__()
        self.isolated_suites = []

    def loadTestsFromModule(self, module, *, pattern=None):
        suite = super().loadTestsFromModule(module, pattern=pattern)
        filename = getattr(module, "__file__", None)
        if not filename:
            return suite
        source = Path(filename).resolve()
        if source.parent != TESTS:
            return suite
        standalone = source.name in STANDALONE_PROFILE_TESTS
        if not standalone and not source.name.startswith("test_world_environment_"):
            return suite

        names = list(test_ids(suite))
        if names:
            # Script entry points expose their tests under __main__ instead of the discovery module.
            if standalone:
                prefix = module.__name__ + "."
                if any(not name.startswith(prefix) for name in names):
                    return suite
                names = [name[len(prefix):] for name in names]
                entry = [str(source)]
            else:
                entry = ["-m", "unittest"]
            self.isolated_suites.append((module.__name__, entry, names))
        return self.suiteClass()


class ProjectTestProgram(unittest.TestProgram):
    def runTests(self):
        # A filtered run can consist entirely of tests scheduled for children.
        if self.testLoader.isolated_suites and self.test.countTestCases() == 0:
            self.result = unittest.TestResult()
        else:
            super().runTests()


def main():
    # Use the same local imports in the discovery process and its children.
    roots = [str(TESTS), str(TESTS.parent / "scripts"), str(TESTS.parent / "src")]
    sys.path[:0] = roots
    env = os.environ.copy()
    env["PYTHONPATH"] = os.pathsep.join(roots + ([env["PYTHONPATH"]] if env.get("PYTHONPATH") else []))
    loader = ProjectLoader()
    program = ProjectTestProgram(module=None, testLoader=loader, exit=False)
    result = program.result
    success = result.wasSuccessful()
    if not loader.isolated_suites:
        if result.testsRun == 0 and not result.skipped and success:
            return 5
        return 0 if success else 1

    flags = []
    if program.verbosity != 1:
        flags.append("-v" if program.verbosity > 1 else "-q")
    if program.failfast:
        flags.append("-f")
    if program.buffer:
        flags.append("-b")
    if program.tb_locals:
        flags.append("--locals")
    if program.catchbreak:
        flags.append("-c")
    if getattr(program, "durations", None) is not None:
        flags.extend(["--durations", str(program.durations)])
    for module_name, entry, names in loader.isolated_suites:
        if program.failfast and not success:
            break
        print(f"Running {module_name} in a fresh Python process", file=sys.stderr, flush=True)
        child = subprocess.run([sys.executable, "-B", *entry, *flags, *names], env=env)
        if child.returncode:
            success = False
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main())
