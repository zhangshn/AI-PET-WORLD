"""Exercise both config compilers without starting a training job."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from compile_stage4_direct_clean_latent_stage0_active_config import write_exclusive as write_clean
from compile_stage4_direct_responsibility_residual_stage0_active_config import write_exclusive as write_residual


class Stage0PublicationTests(unittest.TestCase):
    def test_two_writers_keep_the_first_complete_result(self):
        with TemporaryDirectory() as directory, ExitStack() as hooks:
            target = Path(directory) / "result.json"
            barrier = Barrier(2, timeout=10)

            def synchronised(publish):
                def call(src, dst, *args, **kwargs):
                    if Path(dst) == target:
                        barrier.wait()
                    return publish(src, dst, *args, **kwargs)
                return call

            for name in ("replace", "rename", "link"):
                hooks.enter_context(patch.object(os, name, synchronised(getattr(os, name))))

            def attempt(writer, value):
                try:
                    writer(target, value)
                except FileExistsError:
                    return None
                return value

            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(attempt, writer, {"编译器": name})
                           for writer, name in ((write_clean, "clean"), (write_residual, "residual"))]
            winners = [result for future in futures if (result := future.result()) is not None]
            self.assertEqual(winners, [json.loads(target.read_bytes())])
            self.assertEqual(list(target.parent.iterdir()), [target])

    def test_serialization_failure_leaves_directory_retryable(self):
        for writer in (write_clean, write_residual):
            with self.subTest(writer=writer), TemporaryDirectory() as directory:
                target = Path(directory) / "result.json"
                with self.assertRaises(TypeError):
                    writer(target, {"value": object()})
                self.assertEqual(list(target.parent.iterdir()), [])
                writer(target, {"value": "配置"})
                expected = '{\n  "value": "配置"\n}\n'.encode()
                self.assertEqual(target.read_bytes(), expected)
                with self.assertRaises(FileExistsError):
                    writer(target, {"value": "other"})
                self.assertEqual(target.read_bytes(), expected)


if __name__ == "__main__":
    unittest.main()
