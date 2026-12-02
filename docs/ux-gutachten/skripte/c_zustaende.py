"""States and edges: outline typing race, long title, window sizes, dark UI, English UI."""
from common import *
import uuid
LONG = "Abstimmung der bereichsübergreifenden Anforderungen an die Schnittstellenarchitektur mit allen beteiligten Fachbereichen, dem Betriebsrat und der Datenschutzbeauftragten bis Ende des dritten Quartals"
def overflow(page):
    return page.evaluate("""(() => { const d = document.documentElement; const out = [];
      for (const e of document.querySelectorAll('header *, .toolbar *, .sidebar *, .sheet-tabs *, footer *, .statusbar *')) { if (e.offsetParent === null) continue; const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 && r.width > 0) out.push((e.className||e.tagName).toString().slice(0,30) + ':' + (e.textContent||'').trim().slice(0,20)); }
      const clipped = [...document.querySelectorAll('header *, .toolbar *, .sidebar [role=tab], .sheet-tabs *, footer *, .statusbar *')].filter(e => e.offsetParent !== null && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && e.textContent.trim()).map(e => (e.className||e.tagName).toString().slice(0,24) + ':' + e.textContent.trim().slice(0,28) + ' ' + e.clientWidth + '/' + e.scrollWidth);
      return {docScrollW: d.scrollWidth, innerW: innerWidth, beyond: out.slice(0,8), clipped: clipped.slice(0,10)} })()""")
with sync_playwright() as p:
    # outline typing race
    b, page = open_page(p)
    new_from_template(page)
    page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(500)
    page.locator(".outline-row").nth(2).click(); page.keyboard.press("End"); page.keyboard.press("Enter"); page.keyboard.type("Schnell getippt", delay=60); page.wait_for_timeout(600)
    print("outline after Enter + typing at 60 ms/char:", [r for r in page.locator(".outline-row textarea, .outline-row input[type=text]").evaluate_all("e => e.map(x => x.value)") if "Ziel" in r or "getippt" in r or r == ""])
    shot(page, "c-gliederung-tippen-nach-enter")
    page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(400)
    # long title
    node(page, "Risiko 1").dblclick(); page.keyboard.press("Meta+a"); page.keyboard.type(LONG); page.wait_for_timeout(300); shot(page, "c-langer-titel-beim-tippen")
    page.keyboard.press("Enter"); page.wait_for_timeout(700); page.get_by_role("button", name="An Fenster anpassen (⇧1)").click(); page.wait_for_timeout(500); shot(page, "c-langer-titel")
    page.get_by_role("tab", name="Thema").click(); node(page, "Abstimmung").click(); page.wait_for_timeout(300); shot(page, "c-langer-titel-seitenleiste")
    page.get_by_role("tab", name="Aufgaben").click(); page.wait_for_timeout(200)
    # document title long
    t = page.get_by_label("Dokumenttitel"); t.fill("Projektplan Einführung Dokumentenmanagement 2027 – Entwurf für den Lenkungsausschuss"); t.press("Enter"); page.wait_for_timeout(300)
    for w, h in ((1440, 900), (1000, 700), (800, 600)):
        page.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(500)
        page.mouse.click(w * 0.3, h * 0.8); page.get_by_role("tab", name="Format").click(); node(page, "Ziele").click(); page.wait_for_timeout(300)
        shot(page, f"c-fenster-{w}x{h}"); print(w, h, overflow(page))
        vis = page.evaluate("[...document.querySelectorAll('header button, header select, header input, .toolbar button, .toolbar select, .toolbar input')].filter(e => { const r = e.getBoundingClientRect(); return r.width === 0 || r.right > innerWidth || e.offsetParent === null }).map(e => e.getAttribute('aria-label') || e.title)")
        print("   toolbar controls not visible:", vis)
        cw = page.evaluate("(() => { const s = document.querySelector('.sidebar'); const c = document.querySelector('svg'); return [s ? Math.round(s.getBoundingClientRect().width) : 0, Math.round(c.getBoundingClientRect().width)] })()"); print("   sidebar/canvas width:", cw)
    # export dialog + palette at 800x600
    page.keyboard.press("Meta+e"); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(900); shot(page, "c-fenster-800x600-export")
    print("export dialog box:", page.locator(".export-dialog").bounding_box(), "| button reachable:", page.get_by_role("button", name="Exportieren …", exact=True).bounding_box())
    page.keyboard.press("Escape")
    b.close()
    # dark UI
    b, page = open_page(p, scheme="dark"); new_from_template(page); node(page, "Ziele").click(); page.wait_for_timeout(300); shot(page, "c-dunkel-format")
    page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200); shot(page, "c-dunkel-thema")
    page.keyboard.press("Meta+k"); page.wait_for_timeout(300); shot(page, "c-dunkel-palette"); page.keyboard.press("Escape")
    page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(600); page.locator(".notation-item", has_text="Aufgabe").first.click(); page.wait_for_timeout(400); shot(page, "c-dunkel-bpmn")
    b.close()
    # English UI
    b, page = open_page(p, locale="en-US"); 
    page.get_by_role("button").first.click(); page.wait_for_timeout(300); shot(page, "c-englisch-neu-menue")
    items = page.get_by_role("menuitem").all_inner_texts(); print("EN menu:", items)
    page.get_by_role("menuitem").nth(2).click(); page.wait_for_timeout(800)
    page.locator("[data-node]").nth(1).click(); page.wait_for_timeout(300); shot(page, "c-englisch-format")
    print("EN toolbar:", page.evaluate("[...document.querySelectorAll('header button, .toolbar button')].map(b => b.getAttribute('aria-label')||b.textContent)"))
    print("EN nodes:", [n.text_content() for n in page.locator("[data-node]").all()])
    for tab in page.get_by_role("tab").all_inner_texts():
        page.get_by_role("tab", name=tab).click(); page.wait_for_timeout(200); print("EN tab", tab, ":", page.locator(".side-body").inner_text().replace("\n", " | ")[:260])
    shot(page, "c-englisch-lernen")
    page.keyboard.press("Meta+k"); page.wait_for_timeout(300); print("EN palette:", " ; ".join(c.replace("\n", " ⟶ ") for c in page.locator(".palette [role=option], .command-palette [role=option], .palette li, .command-palette li").all_inner_texts())[:900]); page.keyboard.press("Escape")
    print("EN status:", page.evaluate("document.body.innerText.split('\\n').slice(-3).join(' | ')"))
    page.locator("button", has_text="+ BPMN").click(); page.wait_for_timeout(600); print("EN BPMN palette:", page.locator(".notation-item").all_inner_texts()[:8]); shot(page, "c-englisch-bpmn")
    b.close()
