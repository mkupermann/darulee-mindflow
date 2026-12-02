"""A4 continued: export PDF and Markdown, save, reopen, open a broken file."""
from common import *
import pathlib, subprocess
from a4_berater import SCR, png  # noqa (module body guarded below)
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    body = page.locator(".side-body")
    node(page, "Ziele").click(); page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200)
    body.get_by_role("button", name="Notiz hinzufügen").click(); page.keyboard.type("Mehr **Umsatz** im Segment B2B."); 
    body.get_by_placeholder("Schlagwort + Enter").click(); page.keyboard.type("wichtig"); page.keyboard.press("Enter")
    with page.expect_file_chooser() as fc:
        body.get_by_role("button", name="Datei anhängen …").click()
    fc.value.set_files(str(SCR / "skizze.png")); page.wait_for_timeout(1200)
    page.mouse.click(300, 760)
    dialogs = []
    def on_dialog(path):
        def h(d):
            dialogs.append((d.type, d.message, d.default_value)); d.accept(path) if d.type == "prompt" else d.accept()
        return h
    for fmt, name in (("PDF", "plan.pdf"), ("Markdown", "plan.md"), ("PNG", "plan.png")):
        page.get_by_role("button", name="Exportieren … (⌘E)").click(); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(800)
        page.locator(".export-dialog").get_by_role("radio", name=fmt, exact=True).click(); page.wait_for_timeout(1200)
        shot(page, f"a4-08-export-{fmt.lower()}")
        page.once("dialog", on_dialog(str(SCR / name)))
        t0 = time.time()
        page.get_by_role("button", name="Exportieren …", exact=True).click()
        page.wait_for_function("document.querySelector('.export-dialog') === null", timeout=20000)
        print(fmt, "export took %.2fs" % (time.time() - t0), "toast:", page.locator(".toast").all_inner_texts())
        page.wait_for_timeout(300); shot(page, f"a4-09-nach-export-{fmt.lower()}")
    print("dialogs:", dialogs)
    # save
    page.once("dialog", on_dialog(str(SCR / "plan.mindmap")))
    page.get_by_role("button", name="Sichern (⌘S)").click(); page.wait_for_timeout(1000)
    shot(page, "a4-10-nach-sichern")
    print("header status:", page.locator("header, .toolbar").first.inner_text().replace("\n", " | ")[-200:], "| toast:", page.locator(".toast").all_inner_texts(), "| title:", page.title())
    # edit after save -> status
    node(page, "Team").click(); page.keyboard.press("Tab"); page.keyboard.type("Neu"); page.keyboard.press("Enter"); page.wait_for_timeout(600)
    shot(page, "a4-11-nach-aenderung")
    # cancel a save-as prompt / open broken file
    (SCR / "kaputt.mindmap").write_bytes(b"das ist keine mindmap-datei")
    dialogs.clear()
    h = on_dialog(str(SCR / "kaputt.mindmap")); page.on("dialog", h)
    page.get_by_role("button", name="Öffnen oder importieren … (⌘O)").click(); page.wait_for_timeout(1200)
    page.remove_listener("dialog", h)
    shot(page, "c-fehler-kaputte-datei")
    print("open broken: dialogs:", dialogs, "| toast:", page.locator(".toast").all_inner_texts(), "| nodes:", page.locator("[data-node]").count())
    if page.locator(".toast summary").count():
        page.locator(".toast summary").first.click(); page.wait_for_timeout(200); print("details:", page.locator(".toast").all_inner_texts()); shot(page, "c-fehler-kaputte-datei-details")
    dialogs.clear()
    h = on_dialog(str(SCR / "gibtsnicht.mindmap")); page.on("dialog", h)
    page.get_by_role("button", name="Öffnen oder importieren … (⌘O)").click(); page.wait_for_timeout(1200)
    page.remove_listener("dialog", h)
    print("open missing: toast:", page.locator(".toast").all_inner_texts())
    shot(page, "c-fehler-fehlende-datei")
    b.close()
print(open(SCR / "plan.md").read()[:800])
