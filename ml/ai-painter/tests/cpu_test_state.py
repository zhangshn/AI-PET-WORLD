"""Isolate the PyTorch process state used by CPU unittest fixtures."""
from unittest import TestCase, addModuleCleanup

import torch


def prepare_cpu_test(case: TestCase) -> torch.Tensor:
    """Return the initial RNG state for assertions and restore it even on setup failure."""
    case.addCleanup(torch.set_num_threads, torch.get_num_threads())
    rng = torch.random.get_rng_state().clone()
    case.addCleanup(torch.random.set_rng_state, rng)
    torch.set_num_threads(2)
    return rng


def set_class_threads(case: type[TestCase], count: int) -> None:
    case.addClassCleanup(torch.set_num_threads, torch.get_num_threads())
    torch.set_num_threads(count)


class CpuRngStateCase(TestCase):
    def setUp(self):
        self.rng = prepare_cpu_test(self)

    def tearDown(self):
        self.assertTrue(torch.equal(self.rng, torch.random.get_rng_state()))
        self.assertFalse(torch.cuda.is_initialized())


class CpuBackendStateCase(CpuRngStateCase):
    """Check the same CPU RNG and backend state across a test."""

    def backend_state(self):
        return (
            torch.are_deterministic_algorithms_enabled(),
            torch.is_deterministic_algorithms_warn_only_enabled(),
        )

    def setUp(self):
        super().setUp()
        self.flags = self.backend_state()

    def tearDown(self):
        self.assertTrue(torch.equal(self.rng, torch.random.get_rng_state()))
        self.assertEqual(self.flags, self.backend_state())
        self.assertFalse(torch.cuda.is_initialized())


def prepare_same_call_cpu_module() -> None:
    """Limit CPU use for one module and return reversible settings to the caller."""
    import psutil

    process = psutil.Process()
    affinity = process.cpu_affinity()
    addModuleCleanup(process.cpu_affinity, affinity)
    process.cpu_affinity(affinity[:2])
    if not 0 < len(process.cpu_affinity()) <= 2:
        raise RuntimeError("CPU fixture affinity exceeds two logical CPUs")
    addModuleCleanup(torch.set_num_threads, torch.get_num_threads())
    torch.set_num_threads(2)
    if torch.get_num_interop_threads() != 2:
        torch.set_num_interop_threads(2)
    if torch.cuda.is_initialized():
        raise RuntimeError("CUDA forbidden")


def prepare_guarded_same_call_cpu_module() -> None:
    from unittest.mock import patch

    prepare_same_call_cpu_module()
    for owner, name in ((torch.nn.Module, "__call__"), (torch.autograd, "grad"),
                        (torch.cuda, "_lazy_init"), (torch.optim.Optimizer, "__init__")):
        guard = patch.object(owner, name, side_effect=AssertionError("forbidden real computation/optimizer/CUDA"))
        guard.start()
        addModuleCleanup(guard.stop)
