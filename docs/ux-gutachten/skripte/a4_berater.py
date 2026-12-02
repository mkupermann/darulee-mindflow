"""A4: note, link, tag, image; layout; export PDF + Markdown; save. File dialogs are window.prompt in browser mode."""
from common import *
import struct, zlib, tempfile, pathlib
SCR = pathlib.Path(os.environ.get("UX_SCRATCH", "/private/tmp/claude-502/-Users-m100948-Documents-mindmap-app/c69af236-4fa0-4d94-9bcc-c38b16e3424a/scratchpad")) / "a4"
SCR.mkdir(parents=True, exist_ok=True)
def png(path, w=320, h=200, rgb=(40, 120, 200)):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
png(SCR / "skizze.png")
if __name__ == '__main__':
    with sync_playwright() as p:
        b, page = open_page(p)
        new_from_template(page)
        body = page.locator(".side-body")
        node(page, "Ziele").click(); page.get_by_role("tab", name="Thema").click(); page.wait_for_timeout(200)
        body.get_by_role("button", name="Notiz hinzufügen").click(); page.wait_for_timeout(300)
        shot(page, "a4-01-notiz-editor")
        print("active:", page.evaluate("document.activeElement.tagName"))
        page.keyboard.type("## Zielbild\nMehr **Umsatz** im Segment B2B.\n- Punkt eins\n- Punkt zwei"); page.wait_for_timeout(300)
        shot(page, "a4-02-notiz-getippt")
        print("NOTIZ-Bereich:", body.inner_text().replace("\n", " | ")[:300])
        body.get_by_placeholder("Schlagwort + Enter").click()
        page.wait_for_timeout(300); shot(page, "a4-03-notiz-nach-verlassen")
        page.keyboard.type("wichtig"); page.keyboard.press("Enter"); page.keyboard.type("q1"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
        lk = body.get_by_placeholder("Webadresse oder E-Mail")
        lk.fill("nicht eine adresse"); body.get_by_role("button", name="+").click(); page.wait_for_timeout(400)
        print("link invalid ->", [n["links"] for n in state()["document"]["sheets"][0]["nodes"].values() if n["text"]=="Ziele"], page.locator(".toast").all_inner_texts())
        lk = body.get_by_placeholder("Webadresse oder E-Mail")
        lk.fill("example.org/ziele"); lk.press("Enter"); page.wait_for_timeout(400)
        with page.expect_file_chooser() as fc:
            body.get_by_role("button", name="Datei anhängen …").click()
        fc.value.set_files(str(SCR / "skizze.png")); page.wait_for_timeout(1200)
        shot(page, "a4-04-alles-angehaengt")
        print("THEMA:", body.inner_text().replace("\n", " | ")[:600])
        print("node:", [(n["note"][:20], n["tags"], n["links"], [a.get("name") for a in n["attachments"]]) for n in state()["document"]["sheets"][0]["nodes"].values() if n["text"]=="Ziele"])
        # hover badges on the node
        page.mouse.click(300, 760); page.wait_for_timeout(300); shot(page, "a4-05-thema-mit-abzeichen")
        # layouts
        lay = page.get_by_label("Anordnung")
        print("layouts:", lay.locator("option").all_inner_texts())
        for opt in lay.locator("option").all_inner_texts():
            lay.select_option(label=opt); page.wait_for_timeout(900)
            page.get_by_role("button", name="An Fenster anpassen (⇧1)").click(); page.wait_for_timeout(500)
            shot(page, "a4-06-layout-" + opt.lower().replace(" ", "-").replace("ä", "ae"))
        lay.select_option(label="Mindmap"); page.wait_for_timeout(800)
        # export
        page.get_by_role("button", name="Exportieren … (⌘E)").click(); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(1500)
        shot(page, "a4-07-export-dialog")
        print("EXPORT:", page.locator(".export-dialog").inner_text().replace("\n", " | ")[:900])
        b.close()
