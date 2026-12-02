"""A5 part 2: build start -> task -> gateway -> task -> end by mouse."""
from common import *
def drag(page, a, b, steps=12, hold=False):
    page.mouse.move(*a); page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(a[0] + (b[0]-a[0])*i/steps, a[1] + (b[1]-a[1])*i/steps); page.wait_for_timeout(15)
    if not hold: page.mouse.up()
def centre(box): return (box["x"] + box["width"]/2, box["y"] + box["height"]/2)
if __name__ == "__main__":
  with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(600)
    pal = page.locator(".notation-palette, .notation-panel").first
    print("palette search:", page.get_by_placeholder("Element suchen").count())
    page.get_by_placeholder("Element suchen").fill("gateway"); page.wait_for_timeout(300)
    print("search 'gateway':", page.locator(".notation-item").all_inner_texts())
    page.get_by_placeholder("Element suchen").fill("")
    for name in ("Startereignis", "Aufgabe", "Exklusives Gateway", "Benutzeraufgabe", "Endereignis"):
        it = page.locator(".notation-item", has_text=name).first
        it.scroll_into_view_if_needed(); it.click(); page.wait_for_timeout(400)
    shot(page, "a5-02-fuenf-elemente-eingefuegt")
    sh = [s for s in state()["document"]["sheets"] if s["kind"] == "bpmn"][0]
    print([(n["kind"], n["text"], round(n["position"]["x"]), round(n["position"]["y"])) for n in sh["nodes"].values()])
    # arrange by dragging: put them in a row
    ids = {n["kind"]: n["id"] for n in sh["nodes"].values()}
    order = ["bpmn.start_event", "bpmn.task", "bpmn.exclusive_gateway", "bpmn.user_task", "bpmn.end_event"]
    order = [k for k in order if k in ids] or list(ids)
    print("kinds:", list(ids))
    b.close()
