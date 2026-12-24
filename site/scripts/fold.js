// The page of the rulers: one button opens or closes every chapter, and a link to a chapter opens it. Without this
// script the visitor opens each chapter alone.
const box = document.querySelector('[data-fold]');
if (box) {
  const parts = [...box.querySelectorAll('details')];
  const [open, close] = box.dataset.fold.split('|');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sw';
  const all = () => parts.every((d) => d.open);
  const paint = () => { button.textContent = all() ? close : open; };
  button.addEventListener('click', () => { const to = !all(); for (const d of parts) d.open = to; paint(); });
  box.addEventListener('toggle', paint, true);
  const line = document.createElement('p');
  line.className = 'fold-all';
  line.append(button);
  box.before(line);
  const named = () => {
    const at = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const part = at && at.closest('details');
    if (part && box.contains(part)) { part.open = true; at.scrollIntoView(); }
  };
  addEventListener('hashchange', named);
  // On paper every chapter is open.
  addEventListener('beforeprint', () => { for (const d of parts) d.open = true; });
  named();
  paint();
}
