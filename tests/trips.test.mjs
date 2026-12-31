import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './helpers/loadTypeScript.mjs';
const trips = await loadTypeScript(
  new URL('../src/features/transport/models/trips.ts', import.meta.url),
);

const base = {
  status: 'Scheduled',
  vehicleId: null,
  crew: [],
  order: null,
  serviceDate: '2026-12-01',
  departureAt: '2026-12-01T01:00:00Z',
};

test('UTC times without suffix are read as UTC and shown in Vietnam time', () => {
  assert.equal(trips.vietnamTime('2026-12-01T01:30:00'), '08:30');
  assert.equal(trips.vietnamTime('2026-12-01T01:30:00Z'), '08:30');
  assert.equal(trips.vietnamDateTime('2026-11-30T17:05:00Z'), '01/12 00:05');
});

test('service date labels and day arithmetic cross month boundaries', () => {
  assert.equal(trips.serviceDateLabel('2026-12-01'), 'T3 01/12');
  assert.equal(trips.addDays('2026-11-28', 6), '2026-12-04');
  assert.equal(trips.addDays('2026-12-04', -7), '2026-11-27');
});

test('readiness lists what blocks departure, in backend order', () => {
  assert.deepEqual(trips.tripReadiness(base), [
    'Chưa gán xe',
    'Chưa có tài xế chính',
    'Chưa cấp lệnh vận chuyển',
  ]);
  const ready = {
    ...base,
    vehicleId: 'v',
    crew: [{ driverId: 'd', name: 'A', role: 'Primary' }],
    order: { status: 'Issued' },
  };
  assert.deepEqual(trips.tripReadiness(ready), ['Tài xế chưa nhận lệnh']);
  assert.deepEqual(trips.tripReadiness({ ...ready, order: { status: 'Acknowledged' } }), []);
  assert.deepEqual(trips.tripReadiness({ ...base, status: 'Cancelled' }), []);
});

test('crew rules reject one person in two roles and helpers without a primary', () => {
  assert.deepEqual(
    trips.crewProblems({ primaryDriverId: 'a', secondaryDriverId: 'a', attendantDriverId: null }),
    ['Một người chỉ giữ một vai trò.'],
  );
  assert.deepEqual(
    trips.crewProblems({ primaryDriverId: null, secondaryDriverId: 'b', attendantDriverId: null }),
    ['Chọn tài xế chính trước.'],
  );
  assert.deepEqual(
    trips.crewProblems({ primaryDriverId: null, secondaryDriverId: null, attendantDriverId: null }),
    [],
  );
});

test('quick trip needs a route, a date from today and HH:mm', () => {
  const input = {
    routeId: 'r',
    serviceDate: '2026-12-01',
    departureTime: '07:30',
    participationMode: 'RequestConfirmation',
    vehicleId: null,
    primaryDriverId: null,
  };
  assert.deepEqual(trips.quickTripProblems(input, '2026-12-01'), []);
  assert.equal(
    trips.quickTripProblems({ ...input, serviceDate: '2026-11-30' }, '2026-12-01').length,
    1,
  );
  assert.equal(trips.quickTripProblems({ ...input, departureTime: '7:3' }, '2026-12-01').length, 1);
});

test('trips are grouped per service date and sorted by departure', () => {
  const groups = trips.groupByDate([
    { ...base, id: 2, serviceDate: '2026-12-02', departureAt: '2026-12-02T03:00:00Z' },
    { ...base, id: 1, departureAt: '2026-12-01T05:00:00Z' },
    { ...base, id: 0, departureAt: '2026-12-01T01:00:00Z' },
  ]);
  assert.deepEqual(
    groups.map(([d, list]) => [d, list.map((t) => t.id)]),
    [
      ['2026-12-01', [0, 1]],
      ['2026-12-02', [2]],
    ],
  );
});

test('verify path encodes the public code', () => {
  assert.equal(trips.verifyPath('a_b-C'), '/verify/a_b-C');
  assert.equal(trips.verifyPath('a/b'), '/verify/a%2Fb');
});

test('passenger count on depart/complete is optional, 0-100 when given', () => {
  assert.equal(trips.parsePassengerCount(''), null);
  assert.equal(trips.parsePassengerCount('  '), null);
  assert.equal(trips.parsePassengerCount('0'), 0);
  assert.equal(trips.parsePassengerCount('100'), 100);
  assert.equal(trips.parsePassengerCount('101'), 'invalid');
  assert.equal(trips.parsePassengerCount('-1'), 'invalid');
  assert.equal(trips.parsePassengerCount('2.5'), 'invalid');
});

test('passenger count is prefilled from tickets boarded by the crew', () => {
  assert.equal(trips.suggestedPassengerCount({ boardedCount: 14 }), '14');
  assert.equal(trips.suggestedPassengerCount({ boardedCount: 0 }), '');
  assert.equal(trips.suggestedPassengerCount({ boardedCount: null }), '');
  assert.equal(trips.suggestedPassengerCount({}), '');
  assert.equal(trips.suggestedPassengerCount({ boardedCount: 120 }), '');
});

test('long trip lists are cut into pages in departure order, and a stale page falls back to the last one', () => {
  const list = Array.from({ length: 45 }, (_, i) => ({
    ...base,
    id: String(i),
    departureAt: new Date(Date.UTC(2026, 11, 1, 0, 45 - i)).toISOString(),
  }));
  const first = trips.tripPage(list, 1);
  assert.equal(first.rows.length, 20);
  assert.equal(first.rows[0].id, '44');
  assert.deepEqual([first.page, first.totalPages], [1, 3]);
  const last = trips.tripPage(list, 9);
  assert.deepEqual([last.page, last.rows.length], [3, 5]);
  assert.deepEqual(trips.tripPage([], 1), { rows: [], page: 1, totalPages: 1 });
});

test('TC-RECON reconciliation rows say what differs without calling it a violation', () => {
  const at = (hhmm) => '2026-12-01T' + hhmm + ':00Z';
  const departure = (difference, status, actual) =>
    trips.tripCheckView({
      code: 'DepartureTime',
      status,
      difference,
      expectedAt: at('01:00'),
      actualAt: at(actual),
      expected: null,
      actual: null,
      note: null,
    });
  assert.deepEqual(departure(32, 'NeedsReview', '01:32'), {
    title: 'Giờ xuất bến',
    label: 'Cần kiểm tra',
    tone: 'pending',
    text: 'Dự kiến 08:00, bấm xuất bến 08:32: trễ 32 phút',
    note: null,
  });
  assert.match(departure(-6, 'NeedsReview', '00:54').text, /07:54: sớm 6 phút$/);
  assert.equal(departure(0, 'Match', '01:00').label, 'Khớp');
  assert.match(departure(0, 'Match', '01:00').text, /08:00: đúng giờ$/);

  const passengers = (expected, actual, difference, status) =>
    trips.tripCheckView({ code: 'DeparturePassengers', status, difference, expected, actual });
  assert.equal(
    passengers(17, 20, 3, 'NeedsReview').text,
    'Khai 20 khách, đã soát 17 vé lúc xuất bến: nhiều hơn 3',
  );
  assert.match(passengers(17, 15, -2, 'NeedsReview').text, /ít hơn 2$/);
  assert.equal(passengers(17, 17, 0, 'Match').text, 'Khai 17 khách, đã soát 17 vé lúc xuất bến');
  assert.deepEqual(
    [
      passengers(17, null, null, 'InsufficientData').label,
      passengers(17, null, null, 'InsufficientData').text,
    ],
    ['Chưa đủ dữ liệu', 'Không khai số khách, đã soát 17 vé lúc xuất bến'],
  );

  const running = trips.tripCheckView({
    code: 'RunningTime',
    status: 'NeedsReview',
    difference: -151,
    expected: 300,
    actual: 149,
    note: 'Xe hỏng',
  });
  assert.equal(running.text, 'Dự kiến 5 giờ, chạy 2 giờ 29 phút');
  assert.equal(running.note, 'Xe hỏng');
  assert.doesNotMatch(JSON.stringify(running), /vi phạm/i);
});

test('TC-EARLY a reason is needed only before the time given by the server', () => {
  const trip = { reasonRequiredBefore: '2026-12-01T03:30:00' };
  assert.equal(trips.needsEndReason(trip, new Date('2026-12-01T03:29:59Z')), true);
  assert.equal(trips.needsEndReason(trip, new Date('2026-12-01T03:30:00Z')), false);
  assert.equal(trips.needsEndReason({ reasonRequiredBefore: null }, new Date(0)), false);
  assert.equal(trips.needsEndReason({}, new Date(0)), false);
});
