from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


STATIC = Path(__file__).resolve().parents[1] / "labbily" / "static"


class WorkspaceIconTest(unittest.TestCase):
    def test_symbol_geometry_and_semantic_destinations(self):
        root = ET.parse(STATIC / "labbily/icons/sprite.svg").getroot()
        symbols = list(root)
        names = {symbol.attrib["id"] for symbol in symbols}
        self.assertEqual(len(names), len(symbols), "Every sprite ID must be unique")
        geometry = set()
        for symbol in symbols:
            with self.subTest(symbol=symbol.attrib["id"]):
                self.assertEqual(symbol.attrib["viewBox"], "0 0 24 24")
                paths = tuple(path.attrib["d"] for path in symbol)
                self.assertNotIn(paths, geometry)
                geometry.add(paths)
                for path in symbol:
                    self.assertEqual(path.attrib["stroke"], "currentColor")
                    self.assertEqual(path.attrib["stroke-width"], "1.75")
        registry = (STATIC / "ui-components.js").read_text()
        for group in ("workspaceIcons", "settingIcons"):
            block = re.search(r"const " + group + r" = Object.freeze\(\{([^}]+)\}", registry)
            self.assertIsNotNone(block)
            destinations = re.findall(r"\w+: '([a-z-]+)'", block.group(1))
            self.assertTrue(destinations)
            self.assertFalse(set(destinations) - names)
            self.assertEqual(len(set(destinations)), len(destinations))

    def test_literal_ui_icon_references_resolve(self):
        names = {symbol.attrib["id"] for symbol in ET.parse(STATIC / "labbily/icons/sprite.svg").getroot()}
        aliases = re.search(r"const iconAliases = Object.freeze\(\{([^}]+)", (STATIC / "ui-components.js").read_text())
        for alias, symbol in re.findall(r"(\w+):'([a-z-]+)'", aliases.group(1)):
            self.assertIn(symbol, names)
            names.add(alias)
        for source in STATIC.glob("*.js"):
            with self.subTest(file=source.name):
                references = set(re.findall(r"""\bicon\(['"]([a-z-]+)['"]\)""", source.read_text()))
                self.assertFalse(references - names)
