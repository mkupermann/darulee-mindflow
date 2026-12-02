"""First impression: fresh start, no localStorage."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p, welcome_done=False)
    print("localStorage:", page.evaluate("JSON.stringify(localStorage)"))
    shot(page, "a0-01-erster-start")
    print("--- header")
    dump_buttons(page)
    print(page.logs)
    b.close()
