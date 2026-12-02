"""A3: person directory, task fields, task list filter (mouse)."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    body = page.locator(".side-body")
    page.get_by_role("tab", name="Personen").click(); page.wait_for_timeout(200)
    for nm in ("Anna Schmidt", "Bernd Öztürk"):
        body.get_by_placeholder("Neue Person: Name + Enter").fill(nm)
        body.get_by_role("button", name="+").click(); page.wait_for_timeout(300)
    shot(page, "a3-02-personen")
    print("PERSONEN:", body.inner_text().replace("\n", " | ")[:500])
    body.get_by_role("button", name="Anna Schmidt").click(); page.wait_for_timeout(300)
    shot(page, "a3-03-person-bearbeiten")
    print("PERSON EDIT:", body.inner_text().replace("\n", " | ")[:500]); dump_buttons(page, ".side-body")
    # invalid e-mail
    try:
        em = body.get_by_label("E-Mail"); em.fill("kein-at-zeichen"); em.press("Tab"); page.wait_for_timeout(500)
        print("email stored:", [pp for pp in state()["document"]["people"].values()], page.locator(".toast").all_inner_texts())
    except Exception as e: print("email ERR", str(e)[:200])
    # task
    node(page, "Ziel 1").click(); page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200)
    body.get_by_label("Ist Aufgabe").click(); page.wait_for_timeout(400)
    shot(page, "a3-04-aufgabe-felder")
    print("AUFGABE:", body.inner_text().replace("\n", " | ")[:900]); dump_buttons(page, ".side-body")
    b.close()
