import { calendarDays, names } from './model.js';
import { icon } from './icons.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));
const truncate = (value, length) => {
  const chars = [...String(value ?? '').replace(/\s+/g, ' ')];
  return escape(chars.length > length ? chars.slice(0, length - 1).join('') + '…' : chars.join(''));
};
const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i).toLocaleString('en', { month: 'long' }));
const statusIcon = { complete: 'check', running: 'spinner', failed: '!', interrupted: '!', queued: '·' };

function glyph(name, x, y, size) {
  return `<g transform="translate(${x} ${y})">${icon(name, size)}</g>`;
}

function statusMark(status, x, y) {
  if (status === 'running') {
    return `<circle class="spinner" cx="${x}" cy="${y}" r="5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="21 11"/>`;
  }
  if (status === 'complete') return glyph('check', x - 7, y - 7, 14);
  return `<text class="card-status-mark" x="${x}" y="${y + 4}" text-anchor="middle">${statusIcon[status] ?? '·'}</text>`;
}

function calendar(item) {
  const { offset, count } = calendarDays(item.year, item.month);
  return `<svg width="${item.w}" height="${item.h}" viewBox="0 0 174 145" preserveAspectRatio="none">
    <rect x=".5" y=".5" width="173" height="144" rx="10" fill="#1a2127" stroke="currentColor" stroke-opacity=".34"/>
    ${glyph('calendar', 12, 12, 15)}
    <text class="calendar-title" x="35" y="24">${months[item.month - 1]} ${item.year}</text>
    <path d="M12 34h150" stroke="currentColor" opacity=".18"/>
    ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => `<text class="calendar-week" x="${20 + i * 22.3}" y="49">${day}</text>`).join('')}
    ${Array.from({ length: count }, (_, i) => `<text class="calendar-day" x="${20 + (i + offset) % 7 * 22.3}" y="${65 + Math.floor((i + offset) / 7) * 13}">${i + 1}</text>`).join('')}
  </svg>`;
}

function figure(item) {
  if (item.kind === 'text') {
    return item.text.split('\n').map((line, i) => `<text x="0" y="${item.fontSize * (.85 + i * 1.2)}" font-size="${item.fontSize}" font-weight="550" fill="currentColor" xml:space="preserve">${escape(line)}</text>`).join('');
  }
  if (item.kind === 'calendar') return calendar(item);
  if (item.kind === 'square') return `<rect x="1" y="1" width="${item.w - 2}" height="${item.h - 2}" rx="3" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2"/>`;
  if (item.kind === 'circle') return `<ellipse cx="${item.w / 2}" cy="${item.h / 2}" rx="${item.w / 2 - 1}" ry="${item.h / 2 - 1}" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2"/>`;
  const paths = {
    star: 'M50 3 64 34 98 38 73 62 79 96 50 79 21 96 27 62 2 38 36 34Z',
    arrow: 'M2 50h93M82 8l15 42-15 42',
    'thick-arrow': 'M2 32h59V4l37 46-37 46V68H2Z',
    line: 'M2 50h96',
  };
  const filled = item.kind === 'star' || item.kind === 'thick-arrow';
  return `<svg width="${item.w}" height="${item.h}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible"><path d="${paths[item.kind]}" fill="${filled ? 'currentColor' : 'none'}" fill-opacity=".22" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function group(item) {
  return `<rect class="group-frame" width="${item.w}" height="${item.h}" rx="15"/>
    <path d="M16 43h${item.w - 32}" stroke="currentColor" stroke-opacity=".17"/>
    <rect x="16" y="11" width="23" height="22" rx="5" fill="currentColor" fill-opacity=".13"/>
    ${glyph('layers', 20, 15, 15)}
    <text class="group-title" x="47" y="27">${truncate(item.text, Math.floor((item.w - 115) / 7))}</text>
    <text class="group-count" x="${item.w - 17}" y="27" text-anchor="end">${item.children} ${item.children === 1 ? 'THREAD' : 'THREADS'}</text>`;
}

function connector(id, x, y, active) {
  const start = 300;
  const mid = (140 + y) / 2;
  const curve = `M${start} 140 C${start} ${mid} ${x} ${mid} ${x} ${y}`;
  return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${start}" y1="140" x2="${x}" y2="${y}">
    <stop stop-color="currentColor" stop-opacity=".84"/><stop offset=".52" stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".92"/>
  </linearGradient></defs>
  <path d="${curve}" fill="none" stroke="url(#${id})" stroke-width="1.5"/>
  ${active ? `<path class="flow" d="${curve}" fill="none" stroke="currentColor" stroke-width="2" pathLength="100"/>` : ''}
  <circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>`;
}

function graph(item, session) {
  const status = session?.status ?? 'offline';
  const active = status === 'running';
  const tasks = session?.tasks ?? [];
  const rootName = session?.target && session.target !== 'orchestrator' ? session.target : 'Orchestrator';
  const taskPositions = tasks.map((task, i) => ({
    task, x: 20 + (i % 3) * 190, y: 195 + Math.floor(i / 3) * 104,
  }));
  return `<rect class="thread-frame" width="${item.w}" height="${item.h}" rx="11"/>
    ${glyph('thread', 15, 13, 17)}
    <text class="thread-title" x="41" y="26">${truncate(session?.title ?? 'Crew session unavailable', 55)}</text>
    <circle cx="514" cy="21" r="3" fill="currentColor" opacity="${active ? 1 : .6}"/>
    <text class="thread-status" x="523" y="25">${escape(item.sessionId === 'example' ? 'EXAMPLE' : status.toUpperCase())}</text>
    <path d="M0 42h600" stroke="#30293e"/>
    ${taskPositions.map(({ task, x, y }, i) => connector(`edge-${item.id}-${i}`, x + 90, y, active && task.status !== 'failed')).join('')}
    <g transform="translate(198 72)">
      <rect class="agent-card agent-root" width="204" height="68" rx="9"/>
      <rect class="agent-icon-bg" x="13" y="14" width="34" height="34" rx="8"/>
      ${glyph('bolt', 21, 22, 18)}
      <text class="node-name" x="57" y="28">${truncate(rootName, 17)}</text>
      <text class="node-meta" x="57" y="46">${escape(session?.phase ?? 'Unavailable')}</text>
      ${statusMark(status, 185, 24)}
    </g>
    <circle cx="300" cy="140" r="3" fill="currentColor"/>
    ${taskPositions.map(({ task, x, y }) => `<g transform="translate(${x} ${y})">
      <title>${escape(task.task)}</title>
      <rect class="agent-card" width="180" height="73" rx="8"/>
      <rect class="agent-icon-bg" x="11" y="12" width="26" height="26" rx="6"/>
      ${glyph(({ research: 'search', researcher: 'search', builder: 'layers', review: 'check', reviewer: 'check' })[task.role ?? task.id] ?? 'thread', 16, 17, 16)}
      <text class="node-name" x="44" y="28">${truncate(task.name || task.role || 'Worker', 15)}</text>
      ${statusMark(task.status, 162, 24)}
      <text class="node-task" x="12" y="54">${truncate(task.task, 25)}</text>
    </g>`).join('')}
    ${tasks.length ? '' : '<text class="graph-empty" x="300" y="215" text-anchor="middle">Assignments appear as the crew plans its work</text>'}
    <text class="thread-footer" x="20" y="${item.h - 12}">${tasks.length} ${tasks.length === 1 ? 'assignment' : 'assignments'}</text>`;
}

export function renderItem(item, sessions, selected, dropTarget) {
  const { id, kind, x, y, w, h } = item;
  const transform = `translate(${x} ${y}) translate(${w / 2} ${h / 2}) rotate(${item.rotation}) skewX(${item.skewX}) skewY(${item.skewY}) translate(${-w / 2} ${-h / 2})`;
  const contents = kind === 'group' ? group(item) : kind === 'thread' ? graph(item, sessions.get(item.sessionId)) : figure(item);
  return `<g data-item="${id}" class="diagram-item${dropTarget === id ? ' drop-target' : ''}" transform="${transform}" style="color:${item.color}" aria-label="${names[kind]}">
    <rect width="${w}" height="${h}" fill="transparent"/>
    ${contents}
    ${selected ? `<rect class="selection-outline" x="-3" y="-3" width="${w + 6}" height="${h + 6}" rx="5"/>
      ${kind === 'thread' ? '' : `<rect class="resize-handle" data-resize="true" x="${w - 2}" y="${h - 2}" width="9" height="9" rx="2"/>`}` : ''}
  </g>`;
}

export function monthOptions(selected) {
  return months.map((month, index) => `<option value="${index + 1}"${selected === index + 1 ? ' selected' : ''}>${month}</option>`).join('');
}
