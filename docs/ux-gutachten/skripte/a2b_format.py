"""A2: formatting actions with mouse on the project plan template."""
from common import *
def style_of(text):
    sh = state()["document"]["sheets"][0]
    for n in sh["nodes"].values():
        if n["text"] == text: return n["style"], n["template"]
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    node(page, "Ziele").click(); page.wait_for_timeout(200)
    side = page.locator(".sidebar")
    print("Schnitt select value:", side.get_by_label("Schnitt").input_value(), "| options:", side.get_by_label("Schnitt").locator("option").evaluate_all("o => o.map(x => x.value + '=' + x.textContent)"))
    print("computed font-weight of Ziele:", page.evaluate("getComputedStyle([...document.querySelectorAll('[data-node] text, [data-node] tspan')].find(e => e.textContent==='Ziele')).fontWeight"))
    print("Ausrichtung checked:", side.locator("[role=radio][aria-checked=true]").evaluate_all("o => o.map(x => x.title||x.getAttribute('aria-label')||x.textContent)"))
    # fill colour (native colour input)
    col = side.get_by_label("Farbe", exact=True).first
    print("color input type:", col.get_attribute("type"))
    col.fill("#ffcc00"); page.wait_for_timeout(300)
    side.get_by_role("radio", name="Ellipse").click(); page.wait_for_timeout(300)
    side.get_by_label("Schrift", exact=True).select_option(label="Caveat"); page.wait_for_timeout(300)
    sz = side.get_by_label("Größe", exact=True).first; sz.fill("24"); sz.press("Enter"); page.wait_for_timeout(400)
    scroll_side(page, 0)
    shot(page, "a2-04-ziele-formatiert")
    print("Ziele:", style_of("Ziele"))
    side.get_by_role("button", name="Format kopieren").click(); page.wait_for_timeout(200)
    print("toast after copy:", page.locator(".toast").all_inner_texts())
    node(page, "Team").click(); page.wait_for_timeout(200)
    side.get_by_role("button", name="Format einfügen").click(); page.wait_for_timeout(500)
    shot(page, "a2-05-format-uebertragen")
    print("Team:", style_of("Team"))
    # theme: where? with a topic selected search the sidebar for 'Farbschema'
    print("Farbschema visible with selection:", side.get_by_text("Farbschema").count())
    page.mouse.click(300, 760); page.wait_for_timeout(300)
    print("Farbschema visible without selection:", side.get_by_text("Farbschema").count())
    side.get_by_role("button", name="Ozean").click(); page.wait_for_timeout(600)
    shot(page, "a2-06-farbschema-ozean")
    side.get_by_role("button", name="Nacht").click(); page.wait_for_timeout(600)
    shot(page, "a2-07-farbschema-nacht")
    side.get_by_role("button", name="Klassisch").click(); page.wait_for_timeout(400)
    # mixed selection
    node(page, "Ziele").click(); node(page, "Risiken").click(modifiers=["Shift"]); page.wait_for_timeout(300)
    scroll_side(page, 0); shot(page, "a2-08-mehrfachauswahl-oben")
    scroll_side(page, 420); shot(page, "a2-09-mehrfachauswahl-text")
    print("mixed: Schrift value=", repr(side.get_by_label("Schrift", exact=True).input_value()), "Größe value=", repr(side.get_by_label("Größe", exact=True).first.input_value()), "placeholder=", side.get_by_label("Größe", exact=True).first.get_attribute("placeholder"))
    # reset
    scroll_side(page, 0)
    node(page, "Ziele").click(); side.get_by_role("button", name="Formatierung zurücksetzen").click(); page.wait_for_timeout(500)
    shot(page, "a2-10-zurueckgesetzt")
    print("Ziele after reset:", style_of("Ziele")); print("toast:", page.locator(".toast").all_inner_texts())
    # invalid inputs
    node(page, "Team").click(); sz = side.get_by_label("Größe", exact=True).first
    for v in ("-5", "abc", "9999", ""):
        try:
            sz.fill(v); sz.press("Enter"); page.wait_for_timeout(300)
            print("size input", repr(v), "->", style_of("Team")[0].get("font_size"), "| field:", sz.input_value(), "| toast:", page.locator(".toast").all_inner_texts())
        except Exception as e: print("size input", repr(v), "ERR", str(e)[:120])
    shot(page, "a2-11-ungueltige-groesse")
    print(page.logs[:5])
    b.close()
