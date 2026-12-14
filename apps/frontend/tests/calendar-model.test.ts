import assert from 'node:assert/strict';
import test from 'node:test';
import { projectCalendarDay, calendarToday, formatCalendarTime } from '../src/pages/schedule/calendar-model';
import { formatTime } from '../src/lib/format';

test('orders, listings and drop alerts match store calendar time regardless of device timezone', () => {
  const original = process.env.TZ;
  try {
    for (const timezone of ['UTC', 'Asia/Shanghai', 'America/Los_Angeles']) {
      process.env.TZ = timezone;
      assert.equal(formatTime('2026-12-20T04:00:00Z'), '12-20 12:00');
      assert.equal(formatTime('2026-12-31T16:15:00Z'), '01-01 00:15');
      assert.equal(formatTime('2026-12-20T19:00:00+08:00'), '12-20 19:00');
    }
    assert.equal(formatTime(''), '');
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
import type { DmCalendarData, DmCalendarEntry } from '../src/types';

function entry(overrides: Partial<DmCalendarEntry> = {}): DmCalendarEntry {
  return { id: 'booking', dmId: 'a', sessionId: 'session', sessionTitle: '剧本', storeId: 's1', startsAt: '2026-10-01T12:00:00+08:00', endsAt: '2026-10-02T00:00:00+08:00', date: '2026-10-01', slot: 'noon', status: 'confirmed', ...overrides };
}
function data(commitments: DmCalendarEntry[] = []): DmCalendarData {
  return { month: '2026-10', view: 'merchant', stores: [{ id: 's1', name: '一店' }, { id: 's2', name: '二店' }], dms: [{ id: 'a', name: '阿甲', storeId: 's1' }, { id: 'b', name: '阿乙', storeId: 's2' }, { id: 'c', name: '阿丙', storeId: 's1' }], plans: [{ id: 'p', dmId: 'a', month: '2026-10', maxBookings: 8, days: [{ date: '2026-10-01', slots: ['noon', 'evening'] }] }, { id: 'q', dmId: 'b', month: '2026-10', maxBookings: 4, days: [{ date: '2026-10-01', slots: ['evening'] }] }], monthlyUsage: [{ dmId: 'a', month: '2026-10', count: 2 }], commitments };
}
test('merges planned slots and multiple commitments into one row per DM, retaining unplanned bookings', () => {
  const source = data([entry(), entry({ id: 'second' }), entry({ id: 'third', dmId: 'c' })]);
  const rows = projectCalendarDay(source, '2026-10-01');
  assert.deepEqual(rows.map(row => row.dm.id), ['a', 'b', 'c']);
  assert.deepEqual(rows[0].slots, ['noon', 'evening']);
  assert.equal(rows[0].commitments.length, 2);
  assert.deepEqual(rows[2].slots, []);
  assert.equal(source.monthlyUsage[0].count, 2);
});
test('UTC+8 half-open intervals include crossmonth carryover but exclude midnight endings', () => {
  const source = data([entry({ id: 'carry', startsAt: '2026-09-30T14:00:00Z', endsAt: '2026-10-01T02:00:00Z', date: '2026-09-30' }), entry()]);
  assert.equal(projectCalendarDay(source, '2026-10-01')[0].commitments.length, 2);
  assert.equal(projectCalendarDay(source, '2026-10-02').length, 0);
  assert.equal(projectCalendarDay(source, '2026-09-30')[0].commitments.length, 1);
});
test('filters by store and DM without leaking other rows', () => {
  const source = data([entry({ dmId: 'c' })]);
  assert.deepEqual(projectCalendarDay(source, '2026-10-01', { storeId: 's1' }).map(row => row.dm.id), ['a', 'c']);
  assert.deepEqual(projectCalendarDay(source, '2026-10-01', { dmId: 'b' }).map(row => row.dm.id), ['b']);
  assert.deepEqual(projectCalendarDay(source, '2026-10-01', { storeId: 's1', dmId: 'b' }), []);
});
test('expired holds disappear even before the next response; fixed entries retain no invented role', () => {
  const source = data([entry({ status: 'held', expiresAt: '2026-10-01T04:00:00Z' }), entry({ id: 'fixed', status: 'fixed' })]);
  const rows = projectCalendarDay(source, '2026-10-01', {}, Date.parse('2026-10-01T04:00:00Z'));
  assert.deepEqual(rows[0].commitments.map(item => item.id), ['fixed']);
  assert.equal(rows[0].commitments[0].roleName, undefined);
});
test('today and time labels use UTC+8 regardless of browser timezone', () => {
  assert.equal(calendarToday(new Date('2026-09-30T18:00:00Z')), '2026-10-01');
  assert.equal(formatCalendarTime('2026-09-30T18:00:00Z'), '10-01 02:00');
});
