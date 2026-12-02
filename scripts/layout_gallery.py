#!/usr/bin/env python3
"""Builds a realistic map (6 branches, 3 levels, mixed text lengths) through
the real core and screenshots every automatic layout, for judging whether
each arrangement is actually usable, not just overlap-free.

Prerequisites: dev server and Vite running (see README).
Usage: scripts/layout_gallery.py [output-dir]
"""

import sys
import uuid
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import ui_check as u  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/mindmap-layouts")
OUT.mkdir(parents=True, exist_ok=True)

TREE = {
    "Produktstrategie 2027": [
        ("Kunden", [("Mittelstand", ["Fertigung", "Handel"]), ("Konzerne", []), ("Öffentliche Hand", [])]),
        ("Angebot", [("Plattform", ["Basis", "Premium mit Beratung"]), ("Services", []), ("Schulungen", [])]),
        ("Vertrieb", [("Direktvertrieb", []), ("Partner", ["Systemhäuser", "Berater"]), ("Online", [])]),
        ("Risiken", [("Wettbewerb aus Übersee mit aggressiven Preisen", []), ("Fachkräftemangel", [])]),
        ("Finanzen", [("Investitionen", []), ("Break-even 2028", [])]),
        ("Team", [("Produktmanagement", []), ("Entwicklung", ["Backend", "Frontend", "Qualitätssicherung"]), ("Support", [])]),
    ]
}


def build(page):
    st = u.core_state(page)
    sheet = st["document"]["sheets"][0]["id"]
    root = st["document"]["sheets"][0]["roots"][0]
    cmds = [{"type": "set_node_text", "sheet": sheet, "node": root, "text": next(iter(TREE))}]

    def add(parent, text, index):
        nid = str(uuid.uuid4())
        cmds.append({"type": "add_node", "sheet": sheet, "node": nid, "parent": parent, "index": index, "text": text, "position": {"x": 0, "y": 0}})
        return nid

    for i, (main, subs) in enumerate(next(iter(TREE.values()))):
        m = add(root, main, i)
        for j, (sub, leaves) in enumerate(subs):
            s = add(m, sub, j)
            for k, leaf in enumerate(leaves):
                add(s, leaf, k)
    page.evaluate(
        "cmds => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'execute', params:{command:{type:'batch', commands: cmds}}})})",
        cmds,
    )


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1600, "height": 1000}, locale="de-DE")
        page.goto(u.URL)
        page.wait_for_selector("[data-node]")
        page.get_by_role("button", name="Seitenleiste einklappen").click()
        build(page)
        for kind in ["mindmap", "radial", "tree_right", "tree_down", "org_chart", "fishbone", "timeline"]:
            # Switching back and forth makes the UI pick up the built document and re-arrange.
            page.get_by_label("Anordnung").select_option("free")
            page.wait_for_timeout(200)
            page.get_by_label("Anordnung").select_option(kind)
            page.wait_for_timeout(500)
            page.keyboard.press("Shift+1")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT / f"{kind}.png"))
            print("saved", kind)
        browser.close()


if __name__ == "__main__":
    main()
