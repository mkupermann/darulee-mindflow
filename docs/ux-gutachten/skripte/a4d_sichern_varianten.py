"""Why did the save status stay 'Nicht gespeichert' in a4b? Try variants."""
from common import *
import pathlib, sys
SCR = pathlib.Path("/private/tmp/claude-502/-Users-m100948-Documents-mindmap-app/c69af236-4fa0-4d94-9bcc-c38b16e3424a/scratchpad/a4")
def run(variant):
    with sync_playwright() as p:
        b, page = open_page(p)
        new_from_template(page)
        body = page.locator(".side-body")
        st = lambda: (page.locator(".save-state").all_inner_texts(), state()["dirty"], state().get("path"), page.title())
        node(page, "Ziele").click(); page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200)
        if "note" in variant:
            body.get_by_role("button", name="Notiz hinzufügen").click(); page.keyboard.type("Mehr **Umsatz**"); body.get_by_placeholder("Schlagwort + Enter").click(); page.wait_for_timeout(300)
        if "tag" in variant:
            body.get_by_placeholder("Schlagwort + Enter").click(); page.keyboard.type("wichtig"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
        if "img" in variant:
            with page.expect_file_chooser() as fc:
                body.get_by_role("button", name="Datei anhängen …").click()
            fc.value.set_files(str(SCR / "skizze.png")); page.wait_for_timeout(1200)
        if "export" in variant:
            page.get_by_role("button", name="Exportieren … (⌘E)").click(); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(800)
            page.once("dialog", lambda d: d.accept(str(SCR / "v.pdf")))
            page.get_by_role("button", name="Exportieren …", exact=True).click(); page.wait_for_function("document.querySelector('.export-dialog') === null"); page.wait_for_timeout(500)
        page.mouse.click(300, 760)
        print(variant, "before:", st())
        seen = []
        page.once("dialog", lambda d: (seen.append(d.message), d.accept(str(SCR / f"v-{'-'.join(variant)}.mindmap"))))
        page.get_by_role("button", name="Sichern (⌘S)").click(); page.wait_for_timeout(1500)
        print(variant, "after :", st(), seen, page.locator(".toast").all_inner_texts())
        if "shot" in variant: shot(page, "a4-16-sichern-ohne-wirkung")
        b.close()
for v in (["tag"], ["note"], ["img"], ["export"], ["export", "shot"]):
    run(v)
