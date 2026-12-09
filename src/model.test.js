import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bounds, calendarDays, example, layout, makeItem, starterItems, threadHeight } from './model.js';

test('groups stack live threads and clamp to fit all assignments', () => {
  const items = starterItems();
  const group = items[0];
  group.w = group.h = 1;
  items.push(makeItem('thread', 0, 0, { sessionId: 'large', parent: group.id }));
  const large = { ...example, tasks: [...example.tasks, ...example.tasks] };
  const [container, first, ...rest] = layout(items, new Map([['example', example], ['large', large]]));
  const second = rest.at(-1);
  assert.equal(container.w, 640);
  assert.equal(first.x, second.x);
  assert.equal(second.y, first.y + threadHeight(example) + 12);
  assert.equal(container.y + container.h, second.y + threadHeight(large) + 20);
});

test('calendar handles leap years and Monday-first offsets', () => {
  assert.deepEqual(calendarDays(2024, 2), { offset: 3, count: 29 });
  assert.deepEqual(calendarDays(1900, 2), { offset: 3, count: 28 });
});

test('selection bounds include skew and rotation', () => {
  const item = makeItem('square', 0, 0, { w: 100, h: 50, rotation: 90, skewX: 45 });
  const result = bounds(item);
  assert.deepEqual(Object.fromEntries(Object.entries(result).map(([key, value]) => [key, Math.round(value)])),
    { x1: 25, y1: -50, x2: 75, y2: 100 });
});
