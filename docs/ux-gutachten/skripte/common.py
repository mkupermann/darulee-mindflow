"""Shared helpers for the UX review walkthrough. Own instances only: UI 5183, core 5184."""
import json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

UI = "http://localhost:5183/"
RPC = "http://127.0.0.1:5184/rpc"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "belege")


def rpc(method, params=None):
    body = {"method": method}
    if params is not None:
        body["params"] = params
    req = urllib.request.Request(RPC, data=json.dumps(body).encode(), method="POST")
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read().decode())


def state():
    r = rpc("state")
    return r.get("result", r)


def open_page(p, w=1440, h=900, welcome_done=True, locale="de-DE", scheme="light", lang=None):
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": w, "height": h}, locale=locale, color_scheme=scheme,
                              permissions=["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    if welcome_done:
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
    logs = []
    page.on("console", lambda m: logs.append((m.type, m.text)) if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: logs.append(("pageerror", str(e))))
    page.goto(UI)
    page.wait_for_selector("[data-node]", timeout=15000)
    page.wait_for_timeout(500)
    page.logs = logs
    return browser, page


def shot(page, name, full=False):
    path = os.path.join(OUT, name + ".png")
    page.screenshot(path=path, full_page=full)
    print("shot", name)
    return path


def node(page, text):
    return page.locator("[data-node]", has=page.locator(f"text={text}")).first


def dump_buttons(page, scope="body"):
    """Print visible buttons with accessible name and size."""
    js = """(scope) => [...document.querySelector(scope).querySelectorAll('button,[role=button],[role=tab],[role=menuitem],[role=radio],select,input,a,textarea')]
      .filter(e => e.offsetParent !== null)
      .map(e => { const r = e.getBoundingClientRect(); return [e.tagName.toLowerCase(), e.getAttribute('role')||'', (e.getAttribute('aria-label')||''), (e.innerText||'').trim().slice(0,30), e.title||'', Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })"""
    for row in page.evaluate(js, scope):
        print(row)


def new_from_template(page, name="Projektplan"):
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name=name).click()
    page.wait_for_timeout(800)


def scroll_side(page, top):
    return page.evaluate("""(top) => { const s=[...document.querySelectorAll('.sidebar *')].find(e=>e.scrollHeight>e.clientHeight+20 && ['auto','scroll'].includes(getComputedStyle(e).overflowY)); if(s){s.scrollTop=top; return [s.className, s.scrollHeight, s.clientHeight]} return null }""", top)
