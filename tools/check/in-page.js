// Runs inside the page, for tools/check/browser.ts. It returns the layout problems of the page as it is now:
// sideways overflow, text that is too small, and targets that are too small.
(() => {
    const out = [];
    const doc = document.documentElement;
    const name = (el) => {
      const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      return `<${el.tagName.toLowerCase()}${cls}> "${(el.textContent ?? '').trim().slice(0, 40)}"`;
    };
    if (doc.scrollWidth > window.innerWidth + 1) {
      // Name the first element that reaches past the right edge and is not inside a strip that scrolls by design.
      let culprit = '';
      for (const el of document.body.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.right > window.innerWidth + 1 && r.width > 0) {
          let scroller = false;
          for (let p = el.parentElement; p; p = p.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if (o === 'auto' || o === 'scroll' || o === 'hidden') { scroller = true; break; }
          }
          if (!scroller) { culprit = name(el); break; }
        }
      }
      out.push(`the page is ${doc.scrollWidth}px wide in a ${window.innerWidth}px window${culprit ? `; first element past the edge: ${culprit}` : ''}`);
    }
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none';
    };
    const clipped = (el) => { const r = el.getBoundingClientRect(); return r.width <= 1 && r.height <= 1; };
    // Text below 12 CSS px.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const small = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim() || !visible(el) || clipped(el) || el.closest('sup, script')) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 12) small.add(el);
    }
    for (const el of [...small].slice(0, 3)) out.push(`text smaller than 12px: ${name(el)}`);
    // Targets: controls in the navigation parts must be at least 24 by 24 CSS px (WCAG 2.2, 2.5.8).
    const controls = document.querySelectorAll('.site-head a, .site-head button, .site-head input, .ribbon li a, .river li a, .pager a, .az a, .days a, .compass a, .find-big button, .find-big input, summary');
    let bad = 0;
    for (const el of controls) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if ((r.width < 24 || r.height < 24) && bad++ < 3) out.push(`a target of ${Math.round(r.width)}×${Math.round(r.height)}px, below 24×24: ${name(el)}`);
    }
    return out;
})()
