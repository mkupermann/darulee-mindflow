"""A1 with mouse and visible controls only (keyboard only for typing text)."""
from common import *
import time
with sync_playwright() as p:
    b, page = open_page(p, welcome_done=False)
    clicks = 0
    def click(loc):
        global clicks
        loc.click(); 
    # welcome card stays? try working with it open
    node(page, "Zentrales Thema").click()
    page.wait_for_timeout(200)
    shot(page, "a1-01-thema-ausgewaehlt")
    sub = page.get_by_role("button", name="Unterthema hinzufügen (Tab)")
    sib = page.get_by_role("button", name="Thema darunter hinzufügen (Enter)")
    sub.click(); page.wait_for_timeout(300)
    shot(page, "a1-02-nach-unterthema-knopf")
    print("active element:", page.evaluate("document.activeElement.tagName + '.' + document.activeElement.className"))
    page.keyboard.type("Markt"); page.wait_for_timeout(200)
    shot(page, "a1-03-tippen")
    # commit by clicking empty canvas (mouse-only user)
    page.mouse.click(300, 700); page.wait_for_timeout(400)
    shot(page, "a1-04-klick-ins-leere")
    print("nodes:", [n.text_content() for n in page.locator("[data-node]").all()])
    # second main topic: select centre, click sub again
    node(page, "Zentrales Thema").click(); sub.click(); page.keyboard.type("Produkt"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
    print("after Enter active:", page.evaluate("document.activeElement.tagName + '.' + document.activeElement.className"))
    shot(page, "a1-05-nach-enter")
    # sibling via button while 'Produkt' selected
    sib.click(); page.keyboard.type("Team"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
    # level 3
    for parent, kids in (("Markt", ["Kunden", "Wettbewerb"]), ("Produkt", ["Funktionen", "Preis"]), ("Team", ["Rollen", "Budget"])):
        for k in kids:
            node(page, parent).click(); sub.click(); page.keyboard.type(k); page.keyboard.press("Enter"); page.wait_for_timeout(250)
    page.wait_for_timeout(500)
    shot(page, "a1-06-zehn-themen")
    print("nodes:", [n.text_content() for n in page.locator("[data-node]").all()])
    # rename by double click
    node(page, "Preis").dblclick(); page.wait_for_timeout(300)
    shot(page, "a1-07-doppelklick-umbenennen")
    page.keyboard.press("Meta+a"); page.keyboard.type("Preismodell"); page.keyboard.press("Enter"); page.wait_for_timeout(400)
    print("nodes:", [n.text_content() for n in page.locator("[data-node]").all()])
    # reparent by drag: Budget -> Markt
    src = node(page, "Budget").bounding_box(); dst = node(page, "Markt").bounding_box()
    page.mouse.move(src["x"]+src["width"]/2, src["y"]+src["height"]/2); page.mouse.down()
    steps = 15
    for i in range(1, steps+1):
        page.mouse.move(src["x"]+src["width"]/2 + (dst["x"]+dst["width"]/2 - src["x"]-src["width"]/2)*i/steps,
                        src["y"]+src["height"]/2 + (dst["y"]+dst["height"]/2 - src["y"]-src["height"]/2)*i/steps)
        page.wait_for_timeout(20)
    shot(page, "a1-08-ziehen-ueber-ziel")
    page.mouse.up(); page.wait_for_timeout(700)
    shot(page, "a1-09-nach-umhaengen")
    st = state(); sh = st["document"]["sheets"][0]; ns = sh["nodes"]
    by = {n["text"]: n for n in ns.values()}
    print("Budget parent:", ns[by["Budget"]["parent"]]["text"] if by["Budget"]["parent"] else None)
    # delete via toolbar
    node(page, "Wettbewerb").click()
    page.get_by_role("button", name="Löschen (⌫)").click(); page.wait_for_timeout(400)
    shot(page, "a1-10-nach-loeschen")
    print("toast:", page.locator(".toast").all_inner_texts())
    page.get_by_role("button", name="Rückgängig (⌘Z)").click(); page.wait_for_timeout(500)
    shot(page, "a1-11-nach-rueckgaengig")
    print("nodes:", [n.text_content() for n in page.locator("[data-node]").all()])
    print(page.logs)
    b.close()
