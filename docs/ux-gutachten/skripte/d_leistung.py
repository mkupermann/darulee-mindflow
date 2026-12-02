"""250-topic document (created through RPC), reaction times, placeholder contrast."""
from common import *
import uuid, statistics, random
random.seed(7)
WORDS = "Analyse Angebot Abnahme Architektur Betrieb Budget Datenschutz Einkauf Freigabe Konzept Lieferant Migration Pilot Risiko Schulung Schnittstelle Test Vertrag Wartung Zeitplan".split()
with sync_playwright() as p:
    b, page = open_page(p)
    sh = state()["document"]["sheets"][0]; sid = sh["id"]; root = sh["roots"][0] if "roots" in sh else [n["id"] for n in sh["nodes"].values() if n["parent"] is None][0]
    cmds = []; lvl1 = []
    for i in range(8):
        nid = str(uuid.uuid4()); lvl1.append(nid); cmds.append({"type": "add_node", "sheet": sid, "node": nid, "parent": root, "index": i, "text": f"Arbeitspaket {i+1}", "position": {"x": 0, "y": 0}})
        for j in range(6):
            n2 = str(uuid.uuid4()); cmds.append({"type": "add_node", "sheet": sid, "node": n2, "parent": nid, "index": j, "text": f"{random.choice(WORDS)} {random.choice(WORDS)}", "position": {"x": 0, "y": 0}})
            for k in range(4):
                cmds.append({"type": "add_node", "sheet": sid, "node": str(uuid.uuid4()), "parent": n2, "index": k, "text": f"{random.choice(WORDS)} {i+1}.{j+1}.{k+1}", "position": {"x": 0, "y": 0}})
    r = rpc("execute", {"command": {"type": "batch", "commands": cmds}}); print("rpc ok:", "error" not in r, "| nodes:", len(state()["document"]["sheets"][0]["nodes"]))
    page.wait_for_timeout(6000)  # UI polls every 5 s
    lay = page.get_by_label("Anordnung"); lay.select_option(label="Radial"); page.wait_for_timeout(1500); lay.select_option(label="Mindmap"); page.wait_for_timeout(2000)
    page.get_by_role("button", name="An Fenster anpassen (⇧1)").click(); page.wait_for_timeout(1200)
    shot(page, "c-250-themen-eingepasst"); print("drawn:", page.locator("[data-node]").count(), "zoom:", page.locator("button", has_text="%").first.inner_text())
    page.keyboard.press("Meta+0"); page.wait_for_timeout(800); shot(page, "c-250-themen-100")
    # reaction: add subtopic (Tab) until editor is there; commit until node count grows
    n = lambda: page.locator("[data-node]").count()
    def jump(name):
        page.keyboard.press("Meta+f"); page.keyboard.type(name); page.wait_for_timeout(400); page.keyboard.press("Enter"); page.wait_for_timeout(500); page.keyboard.press("Escape"); page.wait_for_timeout(300)
    jump("Arbeitspaket 3"); shot(page, "c-250-themen-sprung"); print("after jump rings:", page.locator(".selection-ring").count())
    times = {"Tab→Editor": [], "Enter→fertig": [], "Rückgängig": [], "Layoutwechsel": [], "Auswahl→Seitenleiste": []}
    for i in range(5):
        t0 = time.perf_counter(); page.keyboard.press("Tab"); page.wait_for_selector(".inline-editor"); times["Tab→Editor"].append(time.perf_counter() - t0)
        page.keyboard.type(f"Mess {i}")
        t0 = time.perf_counter(); page.keyboard.press("Enter"); page.wait_for_selector(".inline-editor", state="detached"); page.wait_for_function("t => [...document.querySelectorAll('[data-node]')].some(g => g.textContent.includes(t))", arg=f"Mess {i}"); times["Enter→fertig"].append(time.perf_counter() - t0)
        page.keyboard.press("ArrowLeft"); page.wait_for_timeout(250)
    for i in range(3):
        c0 = len(state()["document"]["sheets"][0]["nodes"]); t0 = time.perf_counter(); page.keyboard.press("Meta+z")
        page.wait_for_function("v => [...document.querySelectorAll('[data-node]')].map(g => g.getAttribute('transform')).join('|') !== v", arg=page.evaluate("[...document.querySelectorAll('[data-node]')].map(g => g.getAttribute('transform')).join('|')"), timeout=5000); times["Rückgängig"].append(time.perf_counter() - t0); page.wait_for_timeout(400)
    for opt in ("Baum nach rechts", "Organigramm", "Mindmap"):
        snap = page.evaluate("[...document.querySelectorAll('[data-node]')].map(g => g.getAttribute('transform')).join('|')"); t0 = time.perf_counter(); lay.select_option(label=opt)
        page.wait_for_function("v => [...document.querySelectorAll('[data-node]')].map(g => g.getAttribute('transform')).join('|') !== v", arg=snap, timeout=8000); times["Layoutwechsel"].append(time.perf_counter() - t0); page.wait_for_timeout(1200)
    page.get_by_role("tab", name="Thema").click(); page.get_by_role("button", name="An Fenster anpassen (⇧1)").click(); page.wait_for_timeout(900)
    for idx in (10, 40, 90):
        nd = page.locator("[data-node]").nth(idx); bb = nd.bounding_box()
        if not bb: continue
        old = page.locator(".side-body h2").first.inner_text() if page.locator(".side-body h2").count() else ""
        t0 = time.perf_counter(); page.mouse.click(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2)
        try:
            page.wait_for_function("t => document.querySelector('.side-body h2') && document.querySelector('.side-body h2').textContent !== t", arg=old, timeout=3000); times["Auswahl→Seitenleiste"].append(time.perf_counter() - t0)
        except Exception: print("   Auswahl bei 13 % Zoom traf kein Thema (idx %d, Größe %.0f×%.0f px)" % (idx, bb["width"], bb["height"]))
    for k, v in times.items(): print(f"{k}: n={len(v)} median={statistics.median(v)*1000:.0f} ms max={max(v)*1000:.0f} ms" if v else f"{k}: keine Messung")
    # pan frame time: wheel events, measure rAF intervals
    fr = page.evaluate("""async () => { const ts = []; let run = true; const tick = t => { ts.push(t); if (run) requestAnimationFrame(tick) }; requestAnimationFrame(tick);
        const el = document.elementFromPoint(500, 450); for (let i = 0; i < 60; i++) { el.dispatchEvent(new WheelEvent('wheel', {deltaX: 12, deltaY: 8, clientX: 500, clientY: 450, bubbles: true, cancelable: true})); await new Promise(r => setTimeout(r, 16)) }
        run = false; const d = ts.slice(1).map((t, i) => t - ts[i]); d.sort((a, b) => a - b); return {frames: d.length, median: d[Math.floor(d.length/2)], p95: d[Math.floor(d.length*0.95)], max: d[d.length-1]} }""")
    print("pan (wheel) frame intervals ms:", fr)
    # placeholder contrast
    print("placeholders:", page.evaluate("""(() => { const out = []; const parse = c => c.match(/[\\d.]+/g).map(Number); const lum = c => { const f = v => { v/=255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4)}; return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]) };
      for (const e of document.querySelectorAll('input[placeholder], textarea[placeholder]')) { if (e.offsetParent === null) continue; const fg = parse(getComputedStyle(e, '::placeholder').color); let bg = [255,255,255]; for (let x = e; x; x = x.parentElement) { const c = parse(getComputedStyle(x).backgroundColor); if (c.length < 4 || c[3] > 0.9) { bg = c; break } }
        const a = fg.length > 3 ? fg[3] : 1; const f2 = fg.slice(0,3).map((v,i) => v*a + bg[i]*(1-a)); const L1 = lum(f2), L2 = lum(bg); out.push(e.placeholder.slice(0,22) + ': ' + ((Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)).toFixed(2)) } return out })()"""))
    print("statusbar:", page.evaluate("""(() => { const e = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Tab Unterthema')); const cs = getComputedStyle(e); return [cs.color, cs.fontSize, getComputedStyle(e.parentElement).backgroundColor] })()"""))
    print(page.logs[:3])
    b.close()
