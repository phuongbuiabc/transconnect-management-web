export type DocumentType = 'TRANSPORT_LICENCE' | 'ROUTE_PERMIT' | 'VEHICLE_BADGE';
/** Trạng thái hiển thị do server tính; "Expired" theo ngày Việt Nam. */
export type DocumentState =
  'Pending' | 'Approved' | 'Rejected' | 'Revoked' | 'Replaced' | 'Expired';

export interface OperatingDocument {
  id: string;
  organizationId: string;
  organizationName: string | null;
  documentType: DocumentType;
  subjectId: string;
  subjectLabel: string | null;
  versionNo: number;
  status: Exclude<DocumentState, 'Expired'>;
  effectiveState: DocumentState;
  number: string;
  issuedOn: string;
  issuedBy: string;
  expiresOn: string | null;
  coversFixedRoute: boolean;
  contentType: string;
  size: number;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  version: number;
}

export interface DocumentWarning {
  documentId: string;
  organizationId: string;
  organizationName: string | null;
  documentType: DocumentType;
  subjectId: string;
  subjectLabel: string | null;
  kind: 'Revoked' | 'Expired' | 'ExpiringSoon';
  expiresOn: string | null;
  reason: string | null;
}

export interface OrganizationDocuments {
  documents: OperatingDocument[];
  warnings: DocumentWarning[];
}

export interface DocumentDetail {
  document: OperatingDocument;
  history: OperatingDocument[];
}

export interface DocumentForm {
  documentType: DocumentType;
  subjectId: string;
  number: string;
  issuedOn: string;
  issuedBy: string;
  expiresOn: string;
  coversFixedRoute: boolean;
  confirmed: boolean;
}

export const MAX_FILE_BYTES = 8 * 1024 * 1024;

export const typeLabels: Record<DocumentType, string> = {
  TRANSPORT_LICENCE: 'Giấy phép kinh doanh vận tải',
  ROUTE_PERMIT: 'Thông báo khai thác tuyến',
  VEHICLE_BADGE: 'Phù hiệu xe',
};

/** VieGo chỉ duyệt hồ sơ trên hệ thống, không khẳng định giá trị pháp lý của giấy tờ. */
export const stateLabels: Record<DocumentState, string> = {
  Pending: 'Chờ duyệt',
  Approved: 'VieGo đã duyệt hồ sơ',
  Rejected: 'Từ chối',
  Revoked: 'Đã thu hồi',
  Replaced: 'Bản cũ',
  Expired: 'Hết hạn',
};

export function dateLabel(value: string) {
  return value.slice(0, 10).split('-').reverse().join('/');
}

/** Server trả giờ UTC, có thể thiếu hậu tố Z. */
export function submittedLabel(value: string) {
  const utc = /(Z|[+-]\d\d:\d\d)$/.test(value) ? value : value + 'Z';
  return dateLabel(vietnamToday(new Date(utc)));
}

export function expiryLabel(value: string | null) {
  return value ? dateLabel(value) : 'Chưa ghi nhận hạn';
}

/** Tên giấy kèm xe hoặc tuyến; routeCodes lấy từ danh mục tuyến chuẩn. */
export function documentTitle(
  item: Pick<OperatingDocument, 'documentType' | 'subjectId' | 'subjectLabel'>,
  routeCodes: ReadonlyMap<string, string>,
) {
  const label = typeLabels[item.documentType];
  if (item.documentType === 'VEHICLE_BADGE') return label + ' ' + (item.subjectLabel ?? '');
  if (item.documentType === 'ROUTE_PERMIT')
    return label + ' ' + (routeCodes.get(item.subjectId) ?? '(tuyến không có trong danh mục)');
  return label;
}

export function warningText(item: DocumentWarning) {
  if (item.kind === 'Revoked')
    return 'đã bị thu hồi' + (item.reason ? '. Lý do: ' + item.reason : '');
  if (item.kind === 'Expired') return 'đã hết hạn ngày ' + expiryLabel(item.expiresOn);
  return 'sắp hết hạn, dùng được tới hết ngày ' + expiryLabel(item.expiresOn);
}

/** Bản mới nhất của mỗi giấy, cộng bản đang có hiệu lực khi bản mới còn chờ duyệt. */
export function currentDocuments<
  T extends Pick<OperatingDocument, 'documentType' | 'subjectId' | 'versionNo' | 'effectiveState'>,
>(documents: T[]) {
  const key = (item: T) => item.documentType + item.subjectId;
  const latest = new Map<string, number>();
  for (const item of documents)
    latest.set(key(item), Math.max(latest.get(key(item)) ?? 0, item.versionNo));
  return documents.filter(
    (item) => item.effectiveState === 'Approved' || latest.get(key(item)) === item.versionNo,
  );
}

export interface MissingDocument {
  kind: 'document' | 'link-route';
  text: string;
  documentType?: DocumentType;
  subjectId?: string;
}

/** TC-DOC-012: chỉ nhắc bổ sung; server mới là nơi quyết định có chặn hay không. */
export function missingDocuments({
  organizationId,
  registrations,
  routes,
  vehicles,
  documents,
}: {
  organizationId: string;
  registrations: { serviceTypeCode: string; status: string }[];
  routes: {
    code: string;
    status: string;
    officialRoute?: { id: string; code: string } | null;
  }[];
  vehicles: { vehicleId: string; registrationPlate: string; endedAt: string | null }[];
  documents: Pick<
    OperatingDocument,
    'documentType' | 'subjectId' | 'effectiveState' | 'coversFixedRoute'
  >[];
}): MissingDocument[] {
  const coach = registrations.some(
    (item) =>
      item.serviceTypeCode === 'FIXED_ROUTE_COACH' && ['Pending', 'Approved'].includes(item.status),
  );
  if (!coach) return [];
  const covered = (type: DocumentType, subjectId: string) =>
    documents.some(
      (item) =>
        item.documentType === type &&
        item.subjectId === subjectId &&
        ['Pending', 'Approved'].includes(item.effectiveState) &&
        (type !== 'TRANSPORT_LICENCE' || item.coversFixedRoute),
    );
  const items: MissingDocument[] = [];
  if (!covered('TRANSPORT_LICENCE', organizationId))
    items.push({
      kind: 'document',
      documentType: 'TRANSPORT_LICENCE',
      text: 'Chưa có giấy phép kinh doanh vận tải còn hiệu lực và ghi loại hình tuyến cố định.',
    });
  const active = routes.filter((item) => item.status === 'Active');
  for (const route of active.filter((item) => !item.officialRoute))
    items.push({
      kind: 'link-route',
      text: 'Tuyến ' + route.code + ' chưa gắn mã tuyến chuẩn.',
    });
  const official = new Map(
    active.flatMap((item) =>
      item.officialRoute ? [[item.officialRoute.id, item.officialRoute.code] as const] : [],
    ),
  );
  for (const [id, code] of official)
    if (!covered('ROUTE_PERMIT', id))
      items.push({
        kind: 'document',
        documentType: 'ROUTE_PERMIT',
        subjectId: id,
        text: 'Tuyến ' + code + ' chưa có thông báo khai thác còn hiệu lực.',
      });
  for (const vehicle of vehicles)
    if (!vehicle.endedAt && !covered('VEHICLE_BADGE', vehicle.vehicleId))
      items.push({
        kind: 'document',
        documentType: 'VEHICLE_BADGE',
        subjectId: vehicle.vehicleId,
        text: 'Xe ' + vehicle.registrationPlate + ' chưa có phù hiệu còn hiệu lực.',
      });
  return items;
}

/** Báo lỗi sớm; server vẫn kiểm tra lại, gồm cả nội dung thật của file. */
export function formProblems(
  form: DocumentForm,
  file: { name: string; size: number } | null,
  today: string,
) {
  const problems: string[] = [];
  if (form.documentType === 'ROUTE_PERMIT' && !form.subjectId) problems.push('Chọn tuyến chuẩn.');
  if (form.documentType === 'VEHICLE_BADGE' && !form.subjectId) problems.push('Chọn xe.');
  if (!form.number.trim()) problems.push('Nhập số giấy tờ.');
  if (!form.issuedBy.trim()) problems.push('Nhập nơi cấp.');
  if (!form.issuedOn) problems.push('Nhập ngày cấp.');
  else if (form.issuedOn > today) problems.push('Ngày cấp không được ở tương lai.');
  if (form.documentType === 'VEHICLE_BADGE' && !form.expiresOn)
    problems.push('Phù hiệu phải có ngày hết hạn.');
  if (form.expiresOn && form.issuedOn && form.expiresOn < form.issuedOn)
    problems.push('Ngày hết hạn phải sau ngày cấp.');
  if (!file) problems.push('Chọn file PDF, PNG hoặc JPEG.');
  else if (!/\.(pdf|png|jpe?g)$/i.test(file.name))
    problems.push('File phải là PDF, PNG hoặc JPEG.');
  else if (file.size === 0) problems.push('File đang rỗng.');
  else if (file.size > MAX_FILE_BYTES) problems.push('File không được quá 8 MB.');
  if (!form.confirmed) problems.push('Xác nhận file chỉ chứa dữ liệu giả lập.');
  return problems;
}

export function vietnamToday(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
