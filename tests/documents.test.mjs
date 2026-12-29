import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './helpers/loadTypeScript.mjs';
const model = await loadTypeScript(
  new URL('../src/features/documents/models/documents.ts', import.meta.url),
);

const coach = { serviceTypeCode: 'FIXED_ROUTE_COACH', status: 'Approved' };
const route = (id, official) => ({
  id,
  code: 'R-' + id,
  status: 'Active',
  officialRoute: official ? { id: official, code: '2936.1105.A' } : null,
});
const vehicle = (id, endedAt = null) => ({
  vehicleId: id,
  registrationPlate: '29B-' + id,
  endedAt,
});
const doc = (documentType, subjectId, effectiveState, extra = {}) => ({
  id: documentType + subjectId + effectiveState,
  documentType,
  subjectId,
  effectiveState,
  coversFixedRoute: true,
  versionNo: 1,
  ...extra,
});
const missing = (over) =>
  model.missingDocuments({
    organizationId: 'org',
    registrations: [coach],
    routes: [],
    vehicles: [],
    documents: [doc('TRANSPORT_LICENCE', 'org', 'Approved')],
    ...over,
  });

test('TC-DOC-012 legacy route and vehicle without badge are only reminded', () => {
  const items = missing({ routes: [route('cu', null)], vehicles: [vehicle('1')] });
  assert.deepEqual(
    items.map((x) => [x.kind, x.documentType ?? null, x.subjectId ?? null]),
    [
      ['link-route', null, null],
      ['document', 'VEHICLE_BADGE', '1'],
    ],
  );
});

test('pending or effective documents are not asked for again, ended ones are', () => {
  const routes = [route('a', 'o1'), route('b', 'o1')];
  const ask = (state) =>
    missing({
      routes,
      documents: [doc('TRANSPORT_LICENCE', 'org', 'Approved'), doc('ROUTE_PERMIT', 'o1', state)],
    });
  assert.equal(ask('Approved').length, 0);
  assert.equal(ask('Pending').length, 0);
  // Hai chiều cùng tuyến chuẩn chỉ nhắc một lần.
  for (const state of ['Rejected', 'Revoked', 'Expired', 'Replaced'])
    assert.equal(ask(state).length, 1, state);
  assert.equal(missing({ vehicles: [vehicle('1', '2026-01-01')] }).length, 0);
});

test('licence must cover fixed routes, and nothing is asked without a coach service', () => {
  const narrow = doc('TRANSPORT_LICENCE', 'org', 'Approved', { coversFixedRoute: false });
  assert.equal(missing({ documents: [narrow] })[0].documentType, 'TRANSPORT_LICENCE');
  assert.equal(
    missing({ documents: [], registrations: [{ ...coach, status: 'Pending' }] }).length,
    1,
  );
  assert.equal(
    missing({ documents: [], registrations: [{ ...coach, serviceTypeCode: 'CHARTER' }] }).length,
    0,
  );
});

test('BR-DOC-003 a missing expiry date is never shown as permanent', () => {
  assert.equal(model.expiryLabel(null), 'Chưa ghi nhận hạn');
  assert.equal(model.expiryLabel('2027-01-10'), '10/01/2027');
});

test('labels only claim a VieGo review, never an official verification', () => {
  assert.equal(model.stateLabels.Approved, 'VieGo đã duyệt hồ sơ');
  for (const label of Object.values(model.stateLabels))
    assert.doesNotMatch(label, /xác minh|hợp pháp|cơ quan/i);
});

test('TC-DOC-010 form catches wrong files before upload', () => {
  const form = {
    documentType: 'VEHICLE_BADGE',
    subjectId: 'v1',
    number: 'PH-1',
    issuedOn: '2026-12-01',
    issuedBy: 'Sở',
    expiresOn: '2027-12-01',
    coversFixedRoute: false,
    confirmed: true,
  };
  const file = { name: 'a.PDF', size: 10 };
  assert.deepEqual(model.formProblems(form, file, '2026-12-29'), []);
  const count = (over, f = file) =>
    model.formProblems({ ...form, ...over }, f, '2026-12-29').length;
  assert.equal(count({}, { name: 'a.exe', size: 10 }), 1);
  assert.equal(count({}, { name: 'a.pdf', size: 8 * 1024 * 1024 + 1 }), 1);
  assert.equal(count({}, { name: 'a.pdf', size: 0 }), 1);
  assert.equal(count({}, null), 1);
  assert.equal(count({ confirmed: false }), 1);
  assert.equal(count({ expiresOn: '' }), 1);
  assert.equal(count({ expiresOn: '', documentType: 'ROUTE_PERMIT' }), 0);
  assert.equal(count({ issuedOn: '2026-12-30' }), 1);
  assert.equal(count({ expiresOn: '2026-11-01' }), 1);
  assert.equal(count({ subjectId: '' }), 1);
  assert.equal(count({ subjectId: '', documentType: 'TRANSPORT_LICENCE' }), 0);
});

test('server timestamps are UTC and shown as the Vietnamese day', () => {
  assert.equal(model.submittedLabel('2026-12-28T19:10:00.123'), '29/12/2026');
  assert.equal(model.submittedLabel('2026-12-28T19:10:00Z'), '29/12/2026');
  assert.equal(model.submittedLabel('2026-12-28T16:59:00'), '28/12/2026');
});
