import gzip
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_city_index import write_pages


class CityIndexTests(unittest.TestCase):
    def test_builds_sorted_pages_without_coordinates(self):
        csv = io.StringIO(
            '0.0.0.0,0.255.255.255,ZZ,ZZ,,,0,0\n'
            '1.0.0.0,1.0.0.255,OC,AU,Queensland,"Brisbane (Center)",-27.4,153\n'
            '2001:db8::,2001:db8::ff,EU,CH,Zürich,Zürich,47,8\n')
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_pages(csv, root, '2026-12')
            index = json.loads((root / 'index.json').read_text())
            self.assertEqual(index['ipv4'], ['01000000'])
            self.assertEqual(index['ipv6'], ['20010db8' + '0' * 24])
            with gzip.open(root / '2026-12/ipv4-0.gz', 'rt') as page:
                self.assertEqual(json.load(page), [['01000000', '010000ff', 'AU', 'Queensland', 'Brisbane']])

    def test_rejects_incomplete_data(self):
        with TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):
                write_pages(io.StringIO(''), Path(tmp), '2026-12')
            self.assertFalse((Path(tmp) / 'index.json').exists())
