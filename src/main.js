import { invoke, isTauri } from '@tauri-apps/api/core';
import { bounds, example, figures, layout, makeItem, names, palette, starterItems } from './model.js';
import { escape, monthOptions, renderItem } from './render.js';
import { icon } from './icons.js';
import './style.css';
import exportStyles from './style.css?raw';

const STORAGE = 'smash.board.v1';
const app = document.querySelector('#app');
const get = selector => app.querySelector(selector);
const button = (action, glyph, label, content = '') =>
  `<button type="button" data-action="${action}" title="${label}" aria-label="${label}">${icon(glyph)}${content}</button>`;

app.innerHTML = `
  <header class="topbar">
    <div class="brand"><span class="brand-mark">${icon('bolt', 19)}</span><span>smash<span class="brand-dot">.</span></span></div>
    <div class="breadcrumbs">${icon('layers', 16)} <span>Workspace</span> ${icon('chevron', 12)} <strong>Diagram board</strong></div>
    <div class="top-actions"><span class="saved" id="save-status">${icon('check', 15)} Saved locally</span>
      ${button('export', 'download', 'Export SVG', '<span>Export SVG</span>')}
    </div>
  </header>
  <div class="workspace">
    <aside class="sidebar">
      <div class="sidebar-title"><span>${icon('thread', 18)} Crew sessions</span><span class="source-badge" id="source-badge">LOCAL</span></div>
      <div class="thread-list" id="thread-list"></div>
      <div class="sidebar-bottom"><div class="crew-symbol">${icon('link', 17)}</div><div><strong>crew-ai</strong><span id="source-status">Checking local sessions…</span></div></div>
    </aside>
    <main class="board" aria-label="Diagram board">
      <div class="board-title"><h1>Diagram board</h1></div>
      <div class="toolbar" role="toolbar" aria-label="Canvas tools">
        ${button('pointer', 'pointer', 'Select (V)')}${button('hand', 'hand', 'Pan (H)')}
        <hr>
        ${figures.map(kind => button(kind, kind, `Add ${names[kind].toLowerCase()}`)).join('')}
      </div>
      <svg id="canvas" xmlns="http://www.w3.org/2000/svg" aria-label="SVG canvas">
        <g id="world"></g><rect id="marquee" visibility="hidden"/>
      </svg>
      <div class="canvas-controls">
        <div class="canvas-hint"><kbd>Shift</kbd> + drag to select <span>·</span> <kbd>Space</kbd> + drag to pan</div>
        <div class="zoom-controls">${button('minus', 'minus', 'Zoom out')}<output id="zoom-level">100%</output>${button('plus', 'plus', 'Zoom in')}<i></i>${button('fit', 'fit', 'Fit board')}</div>
      </div>
    </main>
    <aside class="inspector">
      <div class="inspector-heading">${icon('settings', 18)}<strong>Properties</strong></div>
      <div class="inspector-body" id="inspector-body"></div>
    </aside>
  </div>
  <div id="notice" role="status" hidden></div>`;

const board = get('.board');
const canvas = get('#canvas');
const world = get('#world');
const marquee = get('#marquee');
const inspector = get('#inspector-body');
let selection = new Set();
let sessions = new Map([[example.id, example]]);
let items;
try { items = JSON.parse(localStorage.getItem(STORAGE)); } catch { /* The starter board is recoverable. */ }
items = Array.isArray(items) ? items : starterItems();
if (items.some(item => item.id === 'release-group')) selection.add('release-group');
const view = { x: 0, y: 0, zoom: 1 };
let tool = 'pointer';
let gesture;
let dropTarget;
let space = false;
let noticeTimer;
let saveTimer;
let crewError = '';

function save() {
  clearTimeout(saveTimer);
  const status = get('#save-status');
  try {
    localStorage.setItem(STORAGE, JSON.stringify(items));
    status.innerHTML = `${icon('check', 15)} Saved locally`;
  } catch {
    status.textContent = 'Local save failed';
  }
}

function notify(message) {
  const notice = get('#notice');
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3200);
}

function currentLayout() {
  return layout(items, sessions).map(item => ({
    ...item, children: items.filter(child => child.parent === item.id).length,
  }));
}

function paint() {
  world.innerHTML = currentLayout().map(item =>
    renderItem(item, sessions, selection.has(item.id), dropTarget)).join('');
}

function positionView() {
  world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.zoom})`);
  get('#zoom-level').textContent = `${Math.round(view.zoom * 100)}%`;
  board.style.setProperty('--grid-size', `${24 * view.zoom}px`);
  board.style.setProperty('--grid-x', `${view.x}px`);
  board.style.setProperty('--grid-y', `${view.y}px`);
}

function setTool(next) {
  tool = next;
  board.dataset.tool = space ? 'hand' : tool;
  get('.toolbar').querySelectorAll('button').forEach(control => {
    control.setAttribute('aria-pressed', String(control.dataset.action === tool));
  });
}

function extent(placed) {
  const rectangles = placed.map(bounds);
  return rectangles.length ? {
    x1: Math.min(...rectangles.map(box => box.x1)), y1: Math.min(...rectangles.map(box => box.y1)),
    x2: Math.max(...rectangles.map(box => box.x2)), y2: Math.max(...rectangles.map(box => box.y2)),
  } : { x1: 0, y1: 0, x2: 700, y2: 600 };
}

function focusBounds(box, maxZoom = 1) {
  const margin = { top: 77, right: 28, bottom: 63, left: 72 };
  const w = Math.max(1, board.clientWidth - margin.left - margin.right);
  const h = Math.max(1, board.clientHeight - margin.top - margin.bottom);
  view.zoom = Math.max(.1, Math.min(maxZoom, w / Math.max(1, box.x2 - box.x1), h / Math.max(1, box.y2 - box.y1)));
  view.x = margin.left + w / 2 - (box.x1 + box.x2) / 2 * view.zoom;
  view.y = margin.top + h / 2 - (box.y1 + box.y2) / 2 * view.zoom;
  positionView();
}

function zoomAt(factor, x = board.clientWidth / 2, y = board.clientHeight / 2) {
  const newZoom = Math.max(.1, Math.min(4, view.zoom * factor));
  view.x = x - (x - view.x) / view.zoom * newZoom;
  view.y = y - (y - view.y) / view.zoom * newZoom;
  view.zoom = newZoom;
  positionView();
}

function drawSidebar() {
  const live = [...sessions.values()].filter(s => s.id !== example.id && s.status === 'running');
  const other = [...sessions.values()].filter(s => s.id !== example.id && s.status !== 'running');
  const focusedButton = get('#thread-list').contains(document.activeElement) ? document.activeElement.dataset.session : '';
  function row(session) {
    const item = items.find(candidate => candidate.sessionId === session.id);
    const color = item?.color ?? palette[0];
    return `<div class="thread-row${item && selection.has(item.id) ? ' is-selected' : ''}" style="--thread-color:${color}">
      <span class="thread-row-icon">${icon('thread', 16)}</span>
      <div class="thread-row-text"><strong title="${escape(session.title)}">${escape(session.title)}</strong><small>
        <i></i>${escape(session.id === example.id ? 'Example run' : session.phase)}</small></div>
      <button data-session="${escape(session.id)}" title="Pan to ${escape(session.title)}" aria-label="Pan to ${escape(session.title)}">${icon('eye', 17)}</button></div>`;
  }
  const sample = items.some(item => item.sessionId === example.id) ? row(example) : '';
  get('#thread-list').innerHTML = `
    <div class="list-label">ACTIVE THREADS <span>${live.length}</span></div>
    ${live.map(row).join('') || '<p class="empty-threads">No active crew sessions</p>'}
    ${sample ? `<div class="list-label section-gap">EXAMPLE</div>${sample}` : ''}
    ${other.length ? `<div class="list-label section-gap">RECENT RUNS <span>${other.length}</span></div>${other.map(row).join('')}` : ''}`;
  if (focusedButton) {
    [...get('#thread-list').querySelectorAll('button')].find(control => control.dataset.session === focusedButton)?.focus();
  }
  get('#source-badge').textContent = crewError ? 'OFFLINE' : 'LOCAL';
  get('#source-status').textContent = crewError || (isTauri() ? 'Watching local event logs' : 'Desktop app connects live');
}

const numberField = (label, field, value, min, max) =>
  `<label class="property">${label}<input type="number" data-field="${field}" value="${Math.round(value)}" min="${min}" max="${max}"></label>`;

function drawInspector() {
  const placed = currentLayout();
  const active = placed.filter(item => selection.has(item.id));
  if (active.length !== 1) {
    inspector.innerHTML = active.length ? `
      <div class="object-card"><span class="object-icon">${icon('layers')}</span><div><strong>${active.length} items selected</strong><p>Drag to move them together</p></div></div>
      <div class="property-section">${button('remove', 'trash', 'Delete selection', '<span>Delete selection</span>')}</div>`
      : '<p class="inspector-empty">Select an item on the board to edit its properties.</p>';
    return;
  }
  const item = active[0];
  const isGroup = item.kind === 'group';
  const isThread = item.kind === 'thread';
  const isText = item.kind === 'text';
  const session = sessions.get(item.sessionId);
  const title = isGroup ? item.text : isThread ? session?.title ?? 'Crew session' : names[item.kind];
  const groupSelector = isThread ? `<div class="property-section">
    <h2>Group</h2>
    <select aria-label="Thread group" data-field="parent"><option value="">No group</option>
      ${items.filter(group => group.kind === 'group').map(group => `<option value="${group.id}"${group.id === item.parent ? ' selected' : ''}>${escape(group.text)}</option>`).join('')}
    </select></div>` : '';
  inspector.innerHTML = `
    <div class="object-card" style="--object-color:${item.color}"><span class="object-icon">${icon(item.kind)}</span><div><strong id="object-title">${escape(title)}</strong><p>${isGroup ? 'Group container' : names[item.kind]}</p></div></div>
    ${isGroup || isText ? `<div class="property-section">
      <h2>${isGroup ? 'Label' : 'Text'}</h2>
      ${isGroup ? `<input aria-label="Group label" data-field="text" value="${escape(item.text)}">`
        : `<textarea aria-label="Text content" rows="3" data-field="text">${escape(item.text)}</textarea>${numberField('Font size', 'fontSize', item.fontSize, 8, 250)}`}
    </div>` : ''}
    <div class="property-section"><h2>Appearance</h2>
      <label class="color-property">Color <span><input type="color" aria-label="Item color" data-field="color" value="${item.color}"><code id="hex-color">${item.color.toUpperCase()}</code></span></label>
      <div class="swatches">${palette.map(color => `<button title="${color.toUpperCase()}" aria-label="Set color ${color}" data-color="${color}" aria-pressed="${item.color === color}" style="--swatch:${color}"></button>`).join('')}</div>
    </div>
    ${item.kind === 'calendar' ? `<div class="property-section"><h2>Calendar</h2>
      <label class="property">Month<select data-field="month">${monthOptions(item.month)}</select></label>
      ${numberField('Year', 'year', item.year, 1, 9999)}</div>` : ''}
    <div class="property-section"><h2>${isGroup ? 'Layout' : 'Transform'}</h2>
      <div class="fields">
        ${numberField('X', 'x', item.x, -100000, 100000)}${numberField('Y', 'y', item.y, -100000, 100000)}
        ${isThread || isText ? '' : numberField('Width', 'w', item.w, item.minW ?? 12, 10000)}
        ${isThread || isText ? '' : numberField('Height', 'h', item.h, item.minH ?? 12, 10000)}
        ${isGroup || isThread ? '' : numberField('Rotation', 'rotation', item.rotation, -360, 360)}
        ${isGroup || isThread ? '' : numberField('Skew X', 'skewX', item.skewX, -78, 78) + numberField('Skew Y', 'skewY', item.skewY, -78, 78)}
      </div>
      ${isGroup ? '<button type="button" class="fit-group" data-action="fit-group">Fit to contents</button>' : ''}
    </div>
    ${groupSelector}
    <div class="property-section">${button('remove', 'trash', 'Delete item', '<span>Delete item</span>')}</div>`;
  if (item.parent) inspector.querySelectorAll('[data-field="x"],[data-field="y"]').forEach(input => { input.disabled = true; });
}

function refresh() {
  paint();
  drawInspector();
  drawSidebar();
}

function point(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function worldPoint(screen) {
  return { x: (screen.x - view.x) / view.zoom, y: (screen.y - view.y) / view.zoom };
}

function boxBetween(a, b) {
  return { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
}

function select(itemsToSelect) {
  selection = new Set(itemsToSelect);
  refresh();
}

function addItem(kind, screen, values) {
  const location = worldPoint(screen);
  const item = makeItem(kind, location.x, location.y, values);
  item.x -= item.w / 2;
  item.y -= item.h / 2;
  if (kind === 'group') items.unshift(item);
  else items.push(item);
  setTool('pointer');
  select([item.id]);
  save();
}

function focusSession(id) {
  let item = currentLayout().find(candidate => candidate.sessionId === id);
  if (!item && sessions.has(id)) {
    addItem('thread', { x: board.clientWidth / 2, y: board.clientHeight / 2 }, { sessionId: id });
    item = currentLayout().find(candidate => candidate.sessionId === id);
  }
  if (item) {
    select([item.id]);
    focusBounds(bounds(item), 1.15);
  }
}

function setParent(item, parent) {
  const current = currentLayout().find(candidate => candidate.id === item.id);
  item.x = current.x;
  item.y = current.y;
  item.parent = parent || undefined;
}

function changeTextSize(item) {
  const context = document.createElement('canvas').getContext('2d');
  context.font = `550 ${item.fontSize}px system-ui`;
  const lines = item.text.split('\n');
  item.w = Math.max(20, ...lines.map(line => context.measureText(line).width));
  item.h = Math.max(20, item.fontSize * 1.2 * lines.length);
}

function updateField(control) {
  const item = items.find(candidate => selection.has(candidate.id));
  if (!item || selection.size !== 1) return;
  const field = control.dataset.field;
  let value = control.value;
  if (field === 'parent') setParent(item, value);
  else if (control.type === 'number' || field === 'month') {
    if (value === '' || !Number.isFinite(Number(value))) return;
    value = Math.round(Math.max(Number(control.min || -Infinity), Math.min(Number(control.max || Infinity), Number(value))));
    item[field] = value;
  } else item[field] = value;
  if (item.kind === 'text' && ['text', 'fontSize'].includes(field)) changeTextSize(item);
  if (field === 'color') {
    get('#hex-color').textContent = value.toUpperCase();
    inspector.querySelectorAll('[data-color]').forEach(swatch => swatch.setAttribute('aria-pressed', String(swatch.dataset.color === value)));
    drawSidebar();
  }
  if (field === 'text' && item.kind === 'group') get('#object-title').textContent = item.text;
  paint();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 180);
}

inspector.addEventListener('input', event => {
  if (event.target.dataset.field) updateField(event.target);
});
inspector.addEventListener('change', event => {
  if (event.target.dataset.field && event.target.type !== 'color') {
    updateField(event.target);
    if (event.target.type === 'number' || event.target.dataset.field === 'parent') drawInspector();
    save();
  }
});

function removeSelection() {
  const placed = new Map(currentLayout().map(item => [item.id, item]));
  for (const item of items) {
    if (selection.has(item.parent) && !selection.has(item.id)) {
      const { x, y } = placed.get(item.id);
      Object.assign(item, { x, y, parent: undefined });
    }
  }
  items = items.filter(item => !selection.has(item.id));
  select([]);
  save();
}

async function exportSvg() {
  const placed = currentLayout();
  const { x1, y1, x2, y2 } = extent(placed);
  const w = Math.ceil(x2 - x1 + 48);
  const h = Math.ceil(y2 - y1 + 48);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x1 - 24} ${y1 - 24} ${w} ${h}">
  <style><![CDATA[${exportStyles}]]></style><rect x="${x1 - 24}" y="${y1 - 24}" width="${w}" height="${h}" fill="#13121d"/>
  ${placed.map(item => renderItem(item, sessions, false)).join('')}</svg>`;
  if (isTauri()) {
    try {
      if (await invoke('save_svg', { svg })) notify('SVG exported');
    } catch (error) { notify(`Export failed. ${error}`); }
    return;
  }
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'smash-board.svg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

app.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control) return;
  const { action, color, session } = control.dataset;
  if (session) focusSession(session);
  else if (color) {
    const item = items.find(candidate => selection.has(candidate.id));
    if (item) {
      item.color = color;
      refresh();
      inspector.querySelector(`[data-color="${color}"]`)?.focus();
      save();
    }
  } else if (figures.includes(action) || action === 'pointer' || action === 'hand') {
    control.blur();
    setTool(tool === action ? 'pointer' : action);
  } else if (action === 'fit') focusBounds(extent(currentLayout()));
  else if (action === 'plus') zoomAt(1.2);
  else if (action === 'minus') zoomAt(1 / 1.2);
  else if (action === 'remove') removeSelection();
  else if (action === 'export') void exportSvg();
  else if (action === 'fit-group') {
    const group = currentLayout().find(item => selection.has(item.id));
    const stored = items.find(item => item.id === group?.id);
    if (stored) {
      stored.w = group.minW;
      stored.h = group.minH;
      refresh();
      save();
    }
  }
});

canvas.addEventListener('wheel', event => {
  event.preventDefault();
  const { x, y } = point(event);
  if (event.ctrlKey || event.metaKey || !event.deltaX) {
    zoomAt(Math.exp(-event.deltaY * (event.deltaMode === 1 ? .045 : .002)), x, y);
  } else {
    view.x -= event.deltaX;
    view.y -= event.deltaY;
    positionView();
  }
}, { passive: false });

canvas.addEventListener('pointerdown', event => {
  if (gesture || ![0, 1].includes(event.button)) return;
  const start = point(event);
  const at = worldPoint(start);
  const itemId = event.target.closest('[data-item]')?.dataset.item;
  const base = currentLayout();
  if (space || tool === 'hand' || event.button === 1) {
    gesture = { type: 'pan', start, x: view.x, y: view.y };
  } else if (figures.includes(tool)) {
    addItem(tool, start);
    return;
  } else if (event.target.dataset.resize && itemId) {
    gesture = { type: 'resize', start, at, base: base.find(item => item.id === itemId) };
  } else if (event.shiftKey || !itemId) {
    gesture = { type: 'marquee', start, at, base, previous: new Set(selection), itemId, shift: event.shiftKey };
    if (!event.shiftKey) select([]);
  } else {
    if (!selection.has(itemId)) select([itemId]);
    const moving = base.filter(item => selection.has(item.id) && !selection.has(item.parent));
    gesture = { type: 'move', start, at, base: moving };
  }
  canvas.setPointerCapture(event.pointerId);
  event.preventDefault();
});

canvas.addEventListener('pointermove', event => {
  if (!gesture) return;
  const end = point(event);
  if (!gesture.moved && Math.hypot(end.x - gesture.start.x, end.y - gesture.start.y) < 3) return;
  gesture.moved = true;
  const at = worldPoint(end);
  if (gesture.type === 'pan') {
    view.x = gesture.x + end.x - gesture.start.x;
    view.y = gesture.y + end.y - gesture.start.y;
    positionView();
    return;
  }
  if (gesture.type === 'marquee') {
    const screen = boxBetween(gesture.start, end);
    for (const [name, value] of Object.entries({ x: screen.x1, y: screen.y1, width: screen.x2 - screen.x1, height: screen.y2 - screen.y1 })) {
      marquee.setAttribute(name, value);
    }
    marquee.setAttribute('visibility', 'visible');
    const box = boxBetween(gesture.at, at);
    const selected = gesture.base.filter(item => {
      const b = bounds(item);
      return b.x1 >= box.x1 && b.x2 <= box.x2 && b.y1 >= box.y1 && b.y2 <= box.y2;
    });
    selection = new Set(selected.map(item => item.id));
    paint();
    return;
  }
  const dx = at.x - gesture.at.x;
  const dy = at.y - gesture.at.y;
  if (gesture.type === 'resize') {
    const base = gesture.base;
    const item = items.find(candidate => candidate.id === base.id);
    const angle = item.rotation * Math.PI / 180;
    const skewX = Math.tan(item.skewX * Math.PI / 180);
    const skewY = Math.tan(item.skewY * Math.PI / 180);
    const localY = -dx * Math.sin(angle) + dy * Math.cos(angle);
    const localX = dx * Math.cos(angle) + dy * Math.sin(angle) - skewX * localY;
    const dw = localX;
    const dh = localY - skewY * localX;
    if (item.kind === 'text') {
      item.fontSize = Math.max(8, Math.min(250, Math.round(base.fontSize * (1 + dh / Math.max(1, base.h)))));
      changeTextSize(item);
    } else {
      item.w = Math.max(base.minW ?? 12, Math.min(10000, base.w + dw));
      item.h = Math.max(base.minH ?? 12, Math.min(10000, base.h + dh));
    }
  } else {
    for (const base of gesture.base) {
      const item = items.find(candidate => candidate.id === base.id);
      item.parent = undefined;
      item.x = base.x + dx;
      item.y = base.y + dy;
    }
    dropTarget = gesture.base.some(item => item.kind === 'thread')
      ? currentLayout().findLast(item => item.kind === 'group' && !selection.has(item.id) &&
        at.x >= item.x && at.x <= item.x + item.w && at.y >= item.y && at.y <= item.y + item.h)?.id
      : undefined;
  }
  paint();
});

function endGesture(cancelled = false) {
  if (!gesture) return;
  if (cancelled && gesture.type === 'move') {
    for (const base of gesture.base) {
      const item = items.find(candidate => candidate.id === base.id);
      Object.assign(item, { parent: base.parent, x: base.x, y: base.y });
    }
  } else if (cancelled && gesture.type === 'resize') {
    const base = gesture.base;
    Object.assign(items.find(candidate => candidate.id === base.id), { w: base.w, h: base.h, fontSize: base.fontSize });
  } else if (gesture.type === 'move' && gesture.moved && dropTarget) {
    for (const base of gesture.base.filter(item => item.kind === 'thread')) {
      items.find(item => item.id === base.id).parent = dropTarget;
    }
  } else if (gesture.type === 'marquee' && !gesture.moved && gesture.shift && gesture.itemId) {
    selection = gesture.previous;
    if (selection.has(gesture.itemId)) selection.delete(gesture.itemId);
    else selection.add(gesture.itemId);
  }
  if (cancelled && gesture.type === 'marquee') selection = gesture.previous;
  if (!cancelled && gesture.moved && ['move', 'resize'].includes(gesture.type)) save();
  const rerender = gesture.type !== 'pan';
  gesture = undefined;
  dropTarget = undefined;
  marquee.setAttribute('visibility', 'hidden');
  if (rerender) refresh();
}
canvas.addEventListener('pointerup', () => endGesture());
canvas.addEventListener('pointercancel', () => endGesture(true));
canvas.addEventListener('lostpointercapture', () => endGesture(true));

window.addEventListener('keydown', event => {
  if (event.target.closest('input,textarea,select,button,[contenteditable]') || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === 'Space') {
    event.preventDefault();
    space = true;
    setTool(tool);
  } else if (event.key.toLowerCase() === 'v') setTool('pointer');
  else if (event.key.toLowerCase() === 'h') setTool('hand');
  else if (event.key === 'Escape') {
    endGesture(true);
    setTool('pointer');
    select([]);
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    if (selection.size) {
      event.preventDefault();
      removeSelection();
    }
  }
});
window.addEventListener('keyup', event => {
  if (event.code === 'Space') {
    space = false;
    setTool(tool);
  }
});
window.addEventListener('blur', () => {
  space = false;
  setTool(tool);
});
window.addEventListener('pagehide', save);

async function pollCrew() {
  try {
    const incoming = await invoke('crew_sessions');
    const updated = new Map([[example.id, example], ...incoming.map(session => [session.id, session])]);
    const changes = JSON.stringify([...sessions]) !== JSON.stringify([...updated]);
    const wasOffline = crewError;
    crewError = '';
    sessions = updated;
    const active = incoming.filter(session => session.status === 'running' && !items.some(item => item.sessionId === session.id));
    if (active.length && !gesture) {
      const box = extent(currentLayout());
      active.forEach((session, index) => {
        items.push(makeItem('thread', box.x2 + 65, box.y1 + index * 340, { sessionId: session.id }));
      });
      save();
    }
    if ((changes || active.length || wasOffline) && !gesture) {
      paint();
      drawSidebar();
      if (!inspector.contains(document.activeElement)) drawInspector();
    }
  } catch (error) {
    crewError = String(error);
    drawSidebar();
  } finally {
    setTimeout(pollCrew, 1800);
  }
}

setTool('pointer');
refresh();
focusBounds(extent(currentLayout()));
if (isTauri()) void pollCrew();
