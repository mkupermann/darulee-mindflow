"""A7: keyboard only. Command palette, search, navigation, collapse, zoom, fit, sheet switch, focus order."""
from common import *
def sel(page):
    return page.evaluate("[...document.querySelectorAll('.selection-ring')].length") , page.locator(".details h2, .side-body h2").first.inner_text() if page.locator(".side-body h2").count() else None
def active(page):
    return page.evaluate("""(() => { const e = document.activeElement; if(!e) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
      return {tag: e.tagName, cls: (e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).toString().slice(0,30), name: (e.getAttribute('aria-label')||e.title||e.placeholder||e.textContent||'').trim().slice(0,30), outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow.slice(0,40), x: Math.round(r.x), y: Math.round(r.y)} })()""")
def selected_text(page):
    st = state(); return None
if __name__ == '__main__':
    with sync_playwright() as p:
        b, page = open_page(p)
        new_from_template(page)
        zoom = lambda: page.locator("button", has_text="%").first.inner_text()
        texts = lambda: sorted(n["text"] for n in state()["document"]["sheets"][0]["nodes"].values())
        cur = lambda: page.evaluate("(() => { const r = document.querySelector('.selection-ring'); if(!r) return null; const g = r.closest('[data-node]') || r.parentElement; return g ? g.textContent.slice(0,40) : '?' })()")
        selname = lambda: (page.get_by_role("tab", name="Thema").click(), page.wait_for_timeout(120), page.locator(".side-body h2").first.inner_text() if page.locator(".side-body h2").count() else None)[2]
        # start: is anything selected after load? can the keyboard reach the map without a click?
        print("initial focus:", active(page)["tag"], "| selection rings:", page.locator(".selection-ring").count())
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(200); print("after ArrowRight w/o selection: rings =", page.locator(".selection-ring").count())
        page.keyboard.press("Tab"); page.wait_for_timeout(300); print("after Tab w/o selection:", active(page), "nodes:", len(texts()))
        shot(page, "a7-03-tab-ohne-auswahl")
        # palette with selection
        node(page, "Projekt").click(); page.wait_for_timeout(200)
        page.keyboard.press("Meta+k"); page.wait_for_timeout(300)
        opts = page.locator(".palette [role=option], .command-palette [role=option], .palette li, .command-palette li")
        allc = [c.replace("\n", " ⟶ ") for c in opts.all_inner_texts()]
        print("commands with selection:", len(allc)); print(" ; ".join(allc[:40]))
        page.keyboard.type("orga"); page.wait_for_timeout(200); page.keyboard.press("Enter"); page.wait_for_timeout(900)
        print("layout after palette:", page.get_by_label("Anordnung").input_value(), "| focus:", active(page)["tag"]); shot(page, "a7-04-palette-anordnung")
        page.keyboard.press("Meta+z"); page.wait_for_timeout(700); print("undo layout:", page.get_by_label("Anordnung").input_value())
        # navigation
        seq = []
        for k in ("ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowUp"):
            page.keyboard.press(k); page.wait_for_timeout(150); seq.append((k, selname()))
            page.locator("svg").first.focus() if False else None
        print("navigation:", seq)
        b.close()
