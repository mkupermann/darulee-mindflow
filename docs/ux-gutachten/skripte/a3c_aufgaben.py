"""A3 continued: fill task fields, open task list, filter by person."""
from common import *
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    body = page.locator(".side-body")
    page.get_by_role("tab", name="Personen").click()
    for nm in ("Anna Schmidt", "Bernd Öztürk"):
        body.get_by_placeholder("Neue Person: Name + Enter").fill(nm); body.get_by_role("button", name="+").click(); page.wait_for_timeout(300)
    for topic, who, due in (("Ziel 1", "Anna Schmidt", "2026-11-20"), ("Ziel 2", "Bernd Öztürk", "2026-12-24"), ("Konzept", "Anna Schmidt", "2027-01-15")):
        node(page, topic).click(); page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200)
        cb = body.get_by_label("Ist Aufgabe")
        if not cb.is_checked(): cb.click(); page.wait_for_timeout(300)
        body.get_by_label("Status").select_option(label="In Arbeit"); page.wait_for_timeout(200)
        body.locator("select").nth(1).select_option(label="1"); page.wait_for_timeout(200)
        body.locator("input[type=date]").nth(1).fill(due); page.wait_for_timeout(200)
        body.get_by_label("Zuweisen").select_option(label=who); page.wait_for_timeout(400)
    shot(page, "a3-05-aufgabe-ausgefuellt")
    # date end before start
    body.locator("input[type=date]").nth(0).fill("2027-06-01"); page.wait_for_timeout(500)
    shot(page, "a3-06-beginn-nach-faellig")
    print("toast:", page.locator(".toast").all_inner_texts(), "| task:", [n["task"] for n in state()["document"]["sheets"][0]["nodes"].values() if n["text"]=="Konzept"])
    page.get_by_role("tab", name="Aufgaben").click(); page.wait_for_timeout(400)
    shot(page, "a3-07-aufgabenliste")
    print("toast still:", page.locator(".toast").all_inner_texts())
    if page.locator(".toast summary").count():
        page.locator(".toast summary").first.click(); page.wait_for_timeout(200); print("toast details:", page.locator(".toast").all_inner_texts()); shot(page, "a3-08-fehler-details")
    f = body.get_by_placeholder("Filter, z. B.")
    f.click(); page.wait_for_timeout(300); shot(page, "a3-09-filter-fokus")
    f.fill("@anna"); page.wait_for_timeout(400); shot(page, "a3-10-filter-anna")
    print("FILTER @anna:", body.inner_text().replace("\n", " | ")[:400])
    f.fill("@Schmidt"); page.wait_for_timeout(300); print("FILTER @Schmidt:", body.locator(".task-row").count())
    f.fill("anna"); page.wait_for_timeout(300); print("FILTER anna:", body.locator(".task-row").count())
    f.fill("fällig:woche"); page.wait_for_timeout(300); print("FILTER fällig:woche:", body.locator(".task-row").count())
    f.fill("@niemand"); page.wait_for_timeout(300); print("FILTER @niemand:", body.inner_text().replace("\n", " | ")[-120:])
    f.fill("")
    page.get_by_role("tab", name="Personen").click(); body.get_by_role("button", name="Anna Schmidt").click(); page.wait_for_timeout(200)
    body.get_by_role("button", name="Aufgaben zeigen").click(); page.wait_for_timeout(400); shot(page, "a3-11-aufgaben-zeigen")
    print("nach 'Aufgaben zeigen':", body.inner_text().replace("\n", " | ")[:300], "| filter value:", body.locator("input").first.input_value())
    # check off a task in the list
    body.locator(".task-row input[type=checkbox]").first.click(); page.wait_for_timeout(500); shot(page, "a3-12-abgehakt")
    print("LISTE:", body.inner_text().replace("\n", " | ")[:700]); dump_buttons(page, ".side-body")
    b.close()
