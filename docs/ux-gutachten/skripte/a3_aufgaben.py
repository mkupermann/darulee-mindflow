"""Empty states of side tabs, then A3 (task, people, task list filter) with the mouse."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p)
    for tab in ("Thema", "Aufgaben", "Personen", "Lernen"):
        page.get_by_role("tab", name=tab).click(); page.wait_for_timeout(250)
        shot(page, f"c-leer-{tab.lower()}")
        print(tab, "LEER:", page.locator(".side-body").inner_text().replace("\n", " | ")[:400])
    new_from_template(page)
    node(page, "Ziel 1").click(); page.wait_for_timeout(200)
    page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(300)
    shot(page, "a3-01-thema-reiter")
    print("THEMA:", page.locator(".side-body").inner_text().replace("\n", " | ")[:900])
    dump_buttons(page, ".side-body")
    b.close()
