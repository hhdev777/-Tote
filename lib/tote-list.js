export const LIST_OPERATORS = [['all', 'All'], ['contains', 'Contains'], ['prefix', 'Starts with'], ['suffix', 'Ends with'], ['gte', 'Greater than or equal to'],
  ['gt', 'Greater than'], ['lte', 'Less than or equal to'], ['lt', 'Less than'], ['exact', 'Equal to'], ['neq', 'Not equal to']];

export const listOperator = (term, operator) => term ? operator || 'contains' : 'all';

const listDay = text => { const match = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(text); return match ? `${match[3].length === 2 ? '20' : ''}${match[3]}${match[2]}${match[1]}` : ''; };

export function listMatches(value, term, operator) {
  const how = listOperator(term.trim(), operator), a = value.trim().toLowerCase(), b = term.trim().toLowerCase();
  if (how === 'all') return true;
  if (how === 'contains') return a.includes(b);
  if (how === 'prefix') return a.startsWith(b);
  if (how === 'suffix') return a.endsWith(b);
  const days = [listDay(a), listDay(b)], order = days[0] && days[1] ? days[0].localeCompare(days[1]) : a.localeCompare(b, undefined, {numeric: true});
  return {gte: order >= 0, gt: order > 0, lte: order <= 0, lt: order < 0, exact: order === 0, neq: order !== 0}[how];
}

let shutListSigns = null;
export function listSigns(funnel, current, icon, pick) {
  const same = shutListSigns?.funnel === funnel;
  shutListSigns?.();
  if (same) return;
  const rect = funnel.getBoundingClientRect(), box = document.createElement('div');
  box.className = 'tote-lookup-operators tote-list-signs';
  box.setAttribute('role', 'menu');
  const shut = shutListSigns = () => {
    box.remove();
    funnel.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', away, true);
    document.removeEventListener('keydown', keys, true);
    shutListSigns = null;
  };
  shut.funnel = funnel;
  const away = event => { if (!box.contains(event.target) && !funnel.contains(event.target)) shut(); };
  const keys = event => {
    const items = [...box.children], at = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); shut(); funnel.focus(); }
    else if (event.key === 'Tab') shut();
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); items.at((at + (event.key === 'ArrowDown' ? 1 : -1)) % items.length).focus(); }
  };
  for (const [value, label] of LIST_OPERATORS) {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-pressed', String(value === current));
    item.append(icon(`list_${value}`, 14), label);
    item.onclick = () => { shut(); funnel.focus(); pick(value); };
    box.append(item);
  }
  (funnel.closest('dialog') || document.body).append(box); // Outside the page, which can move what is fixed inside it
  box.style.left = `${Math.max(4, Math.min(rect.left, innerWidth - box.offsetWidth - 4))}px`;
  box.style.top = `${rect.bottom + 2}px`; // Under its field, never over it: where there is little room it scrolls
  box.style.maxHeight = `${Math.max(120, innerHeight - rect.bottom - 8)}px`;
  funnel.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', away, true);
  document.addEventListener('keydown', keys, true);
  (box.querySelector('[aria-pressed=true]') || box.firstChild).focus();
}

const listFigure = text => /^-?[\d,]+(\.\d+)?$/.test(text) ? Number(text.replaceAll(',', '')) : null;

function listOrder(a, b) {
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  const days = [listDay(a), listDay(b)], figures = [listFigure(a), listFigure(b)];
  if (days[0] && days[1]) return days[0].localeCompare(days[1]);
  if (figures[0] !== null && figures[1] !== null) return figures[0] - figures[1];
  return a.localeCompare(b, undefined, {numeric: true});
}

export function listSorted(rows, column, descending, text = (row, at) => row[at] || '') {
  if (column < 0) return rows;
  const found = [...rows].sort((a, b) => listOrder(text(a, column).trim(), text(b, column).trim()));
  return descending ? found.reverse() : found;
}
