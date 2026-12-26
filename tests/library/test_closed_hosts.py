"""The harvest tools ask no host whose robots.txt says no."""
import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location("harvest_common", os.path.join(ROOT, "scripts", "common.py"))
common = importlib.util.module_from_spec(spec)
spec.loader.exec_module(common)


class ClosedHosts(unittest.TestCase):
    def test_a_closed_host_is_refused_before_any_request(self):
        class Never:
            def wait(self): raise AssertionError("a request was about to go out")
        for url in ("https://ids.si.edu/ids/deliveryService?id=x", "https://IIIF.micr.io/a/full/max/0/default.jpg", "https://www.rsglobal.pl/a.pdf"):
            with self.assertRaisesRegex(PermissionError, "closed to robots"): common.fetch(url, Never())

    def test_another_host_passes(self):
        for url in ("https://commons.wikimedia.org/a.jpg", "https://collections.si.edu/a", "https://not-ids.si.edu.example.org/a"): common.refuse_closed(url)


if __name__ == "__main__":
    unittest.main()
