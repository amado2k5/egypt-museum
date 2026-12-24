// "Today in Egypt's history" on the home page. The day comes from the clock of the device; the page asks this site
// for the small file of that day and shows its best-known entries. Without this script the section links to the days.
const box = document.querySelector('[data-today]');
if (box) {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const day = `/day/${two(now.getMonth() + 1)}-${two(now.getDate())}/`;
  try {
    const answer = await fetch(`${day}today.json`);
    if (answer.ok) {
      const { title, all, items } = await answer.json();
      const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
      const list = el('ul', 'cards by-year');
      for (const it of items) {
        const li = el('li', 'card');
        const a = el('a', '', it.l);
        a.href = it.u;
        li.append(el('span', 'when', it.y), ' ', a, el('span', 'meta', it.m));
        if (it.d) li.append(el('span', 'desc', it.d));
        list.append(li);
      }
      const more = el('p', 'more');
      const link = el('a', '', all);
      link.href = day;
      more.append(link);
      const head = box.closest('section')?.querySelector('h2');
      if (head && title) head.textContent = title;
      if (items.length) box.replaceChildren(list, more);
    }
  } catch { /* the links of the page stay */ }
}
