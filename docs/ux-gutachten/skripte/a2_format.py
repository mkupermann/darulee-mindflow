"""A2: formatting with mouse on the project plan template."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="Neu (⌘N)").click(); page.wait_for_timeout(300)
    shot(page, "a2-00-neu-menue")
    page.get_by_role("menuitem", name="Projektplan").click(); page.wait_for_timeout(800)
    shot(page, "a2-01-projektplan")
    names = [n.text_content() for n in page.locator("[data-node]").all()]
    print(names)
    page.locator("[data-node]").nth(1).click(); page.wait_for_timeout(200)
    print(page.evaluate("document.querySelector('.sidebar').innerText").replace("\n", " | ")[:2500])
    print(scroll_side(page, 430)); shot(page, "a2-02-format-mitte")
    print(scroll_side(page, 99999)); shot(page, "a2-03-format-unten")
    dump_buttons(page, ".sidebar")
    b.close()
