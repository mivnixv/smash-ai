export const palette = ['#a991ff', '#5bdfc0', '#ffb971', '#ef8ec7', '#79b6ff', '#ebedf5'];
export const figures = ['square', 'circle', 'star', 'arrow', 'thick-arrow', 'line', 'calendar', 'text', 'group'];
export const names = {
  square: 'Square', circle: 'Circle', star: 'Star', arrow: 'Arrow', 'thick-arrow': 'Thick arrow',
  line: 'Line', calendar: 'Calendar', text: 'Text', group: 'Group', thread: 'Thread',
};
export const GROUP_PAD = 20;
export const GROUP_HEADER = 52;
export const THREAD_WIDTH = 600;

export const example = {
  id: 'example', title: 'Launch preparation', status: 'running', phase: 'Delegating',
  tasks: [
    { id: 'research', name: 'Researcher', task: 'Gather launch context', status: 'complete' },
    { id: 'builder', name: 'Builder', task: 'Draft release checklist', status: 'running' },
    { id: 'review', name: 'Reviewer', task: 'Review release readiness', status: 'queued' },
  ],
};

export function makeItem(kind, x, y, values = {}) {
  const date = new Date();
  const dimensions = {
    text: [200, 42], line: [140, 20], arrow: [122, 34], 'thick-arrow': [122, 52],
    calendar: [174, 158], group: [650, 260], thread: [THREAD_WIDTH, 300],
  };
  const [w, h] = dimensions[kind] ?? [86, 86];
  return {
    id: crypto.randomUUID(), kind, x, y, w, h, color: palette[0],
    rotation: 0, skewX: 0, skewY: 0, text: kind === 'group' ? 'New group' : 'Your text',
    fontSize: 24, month: date.getMonth() + 1, year: date.getFullYear(), ...values,
  };
}

export function starterItems() {
  return [
    makeItem('group', 44, 96, { id: 'release-group', text: 'Release pipeline', w: 640, h: 405 }),
    makeItem('thread', 64, 148, { id: 'demo-thread', sessionId: example.id, parent: 'release-group' }),
    makeItem('text', 65, 568, { text: 'Release notes', w: 175, color: palette[5], fontSize: 23 }),
    makeItem('text', 65, 607, { text: 'Review before shipping', w: 190, color: '#a09ab7', fontSize: 14 }),
    makeItem('arrow', 256, 610, { w: 102, h: 17, color: palette[2] }),
    makeItem('star', 397, 586, { w: 42, h: 42, color: palette[2] }),
    makeItem('calendar', 505, 552, { w: 174, h: 145, color: palette[1], month: 12, year: 2026 }),
  ];
}

export function threadHeight(session) {
  const rows = Math.max(1, Math.ceil((session?.tasks.length ?? 0) / 3));
  return 198 + rows * 104;
}

export function layout(items, sessions) {
  const result = items.map(item => ({ ...item }));
  for (const item of result) {
    if (item.kind === 'thread') {
      item.w = THREAD_WIDTH;
      item.h = threadHeight(sessions.get(item.sessionId));
    }
  }
  for (const group of result.filter(item => item.kind === 'group')) {
    const children = result.filter(item => item.parent === group.id);
    group.minW = children.length ? THREAD_WIDTH + 2 * GROUP_PAD : 220;
    group.minH = GROUP_HEADER + GROUP_PAD;
    for (const child of children) {
      child.x = group.x + GROUP_PAD;
      child.y = group.y + group.minH - GROUP_PAD;
      group.minH += child.h + 12;
    }
    if (children.length) group.minH -= 12;
    group.w = Math.max(group.minW, group.w);
    group.h = Math.max(group.minH, group.h);
  }
  return result;
}

export function bounds(item) {
  const angle = (item.rotation ?? 0) * Math.PI / 180;
  const skewX = Math.tan((item.skewX ?? 0) * Math.PI / 180);
  const skewY = Math.tan((item.skewY ?? 0) * Math.PI / 180);
  const points = [[0,0], [item.w,0], [0,item.h], [item.w,item.h]].map(([x,y]) => {
    const a = x - item.w / 2;
    const b = y - item.h / 2;
    const sx = a + skewX * (b + skewY * a);
    const sy = b + skewY * a;
    return [
      item.x + item.w / 2 + sx * Math.cos(angle) - sy * Math.sin(angle),
      item.y + item.h / 2 + sx * Math.sin(angle) + sy * Math.cos(angle),
    ];
  });
  return {
    x1: Math.min(...points.map(p => p[0])), y1: Math.min(...points.map(p => p[1])),
    x2: Math.max(...points.map(p => p[0])), y2: Math.max(...points.map(p => p[1])),
  };
}

export function calendarDays(year, month) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, 1);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCMonth(month, 0);
  return { offset, count: date.getUTCDate() };
}
