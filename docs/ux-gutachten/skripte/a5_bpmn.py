"""A5 part 1: new BPMN sheet, look at palette and empty state."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(800)
    shot(page, "a5-01-bpmn-leer")
    print("tabs:", page.locator(".sheet-tab").all_inner_texts())
    print("SIDE:", page.locator(".sidebar").inner_text().replace("\n", " | ")[:1500])
    print("canvas hint:", page.locator("main, .canvas-wrap, .stage").first.inner_text()[:300] if page.locator("main, .canvas-wrap, .stage").count() else "")
    print("toolbar enabled:", page.evaluate("[...document.querySelectorAll('header button, .toolbar button')].map(b => (b.getAttribute('aria-label')||b.textContent).slice(0,25) + (b.disabled ? ' [aus]' : ''))"))
    items = page.locator(".notation-item")
    print("items:", items.count(), items.first.evaluate("e => [e.tagName, e.draggable, e.title, e.getBoundingClientRect().width, e.getBoundingClientRect().height]"))
    b.close()
