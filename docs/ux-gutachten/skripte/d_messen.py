"""Measurements: contrast, target size, accessible names, font sizes, reaction times; 250-topic document."""
from common import *
import uuid, json, statistics
AUDIT = r"""
(() => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[, /]+/).map(Number); return {r:p[0], g:p[1], b:p[2], a: p.length > 3 ? p[3] : 1} };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4) }; return 0.2126*f(c.r) + 0.7152*f(c.g) + 0.0722*f(c.b) };
  const over = (top, bot) => ({r: top.r*top.a + bot.r*(1-top.a), g: top.g*top.a + bot.g*(1-top.a), b: top.b*top.a + bot.b*(1-top.a), a: 1});
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break } } let base = {r:255,g:255,b:255,a:1}; for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base); return base };
  const visible = e => { const r = e.getBoundingClientRect(); return e.offsetParent !== null && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth };
  const contrast = [], small = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || !visible(el)) continue;
    const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    const txt = own || ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') ? (el.value || el.placeholder) : '');
    if (!txt) continue;
    const cs = getComputedStyle(el); let fg = parse(cs.color); if (!fg) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
    const bg = bgOf(el); fg = over({...fg, a: fg.a * op}, bg);
    const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700; const large = size >= 24 || (bold && size >= 18.66);
    const disabled = el.disabled || el.closest('[disabled]') || el.getAttribute('aria-disabled') === 'true';
    const isPlaceholder = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !el.value;
    const key = (el.className || el.tagName).toString().slice(0, 28) + '|' + Math.round(ratio * 10);
    if (ratio < (large ? 3 : 4.5) && !seen.has(key)) { seen.add(key); contrast.push({text: txt.slice(0, 30), cls: (el.className || el.tagName).toString().slice(0, 28), ratio: +ratio.toFixed(2), size, disabled: !!disabled, placeholder: isPlaceholder}) }
    if (size < 11) small.push({text: txt.slice(0, 24), size, cls: (el.className || el.tagName).toString().slice(0, 24)});
  }
  const targets = [], unnamed = [];
  for (const el of document.querySelectorAll('button, [role=button], [role=tab], [role=radio], [role=menuitem], a[href], input, select, textarea, summary')) {
    if (!visible(el)) continue; const r = el.getBoundingClientRect();
    const lab = el.closest('label');
    const name = (el.getAttribute('aria-label') || el.title || (el.labels && el.labels.length ? el.labels[0].textContent : '') || el.textContent || el.placeholder || '').trim();
    const eff = lab ? lab.getBoundingClientRect() : r;
    if (eff.width < 24 || eff.height < 24) targets.push({name: name.slice(0, 26), w: Math.round(eff.width), h: Math.round(eff.height), tag: el.tagName.toLowerCase() + (el.type ? ':' + el.type : '')});
    if (!name) unnamed.push({tag: el.tagName.toLowerCase() + (el.type ? ':' + el.type : ''), cls: (el.className || '').toString().slice(0, 24), x: Math.round(r.x), y: Math.round(r.y)});
  }
  return {contrast, small, targets, unnamed};
})()
"""
def summarize(tag, res):
    print(f"== {tag}: contrast<AA {len(res['contrast'])}, small<11px {len(res['small'])}, targets<24 {len(res['targets'])}, unnamed {len(res['unnamed'])}")
    for c in sorted(res["contrast"], key=lambda c: c["ratio"])[:14]: print("   K", c)
    sm = {}
    for s in res["small"]: sm.setdefault((s["size"], s["cls"]), s["text"])
    for k, v in list(sm.items())[:8]: print("   S", k, v)
    tg = {}
    for t in res["targets"]: tg.setdefault((t["w"], t["h"], t["tag"]), []).append(t["name"])
    for k, v in sorted(tg.items())[:14]: print("   T", k, len(v), v[:3])
    for u in res["unnamed"][:10]: print("   N", u)
if __name__ == "__main__":
  out = {}
  with sync_playwright() as p:
    for scheme in ("light", "dark"):
        b, page = open_page(p, scheme=scheme)
        new_from_template(page)
        node(page, "Ziele").click(); page.wait_for_timeout(200)
        out[f"{scheme}/format"] = page.evaluate(AUDIT); summarize(f"{scheme} · Format, Thema ausgewählt", out[f"{scheme}/format"])
        page.get_by_role("tab", name="Thema").click(); page.locator(".side-body").get_by_label("Ist Aufgabe").click(); page.wait_for_timeout(300)
        out[f"{scheme}/thema"] = page.evaluate(AUDIT); summarize(f"{scheme} · Thema mit Aufgabe", out[f"{scheme}/thema"])
        if scheme == "light":
            page.get_by_role("tab", name="Aufgaben").click(); page.wait_for_timeout(200); out["light/aufgaben"] = page.evaluate(AUDIT); summarize("light · Aufgaben", out["light/aufgaben"])
            page.get_by_role("tab", name="Lernen").click(); page.wait_for_timeout(200); out["light/lernen"] = page.evaluate(AUDIT); summarize("light · Lernen", out["light/lernen"])
            page.keyboard.press("Meta+e"); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(600); out["light/export"] = page.evaluate(AUDIT); summarize("light · Export", out["light/export"]); page.keyboard.press("Escape")
            page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(600); out["light/bpmn"] = page.evaluate(AUDIT); summarize("light · BPMN", out["light/bpmn"])
        b.close()
  json.dump(out, open(os.path.join(OUT, "d-messwerte-audit.json"), "w"), ensure_ascii=False, indent=1)
