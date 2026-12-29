import { request } from '../../../core/api/client';
import type { PagedResult } from '../../../core/api/contracts';
import type { OfficialRoute } from '../../transport/models/transport';
import type {
  DocumentDetail,
  DocumentForm,
  DocumentWarning,
  OperatingDocument,
  OrganizationDocuments,
} from '../models/documents';

const org = (id: string) => '/organizations/' + encodeURIComponent(id) + '/operating-documents';
const admin = '/operating-documents/admin';
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
const binary = { headers: { Accept: 'application/octet-stream' } };

export const documentsApi = {
  list: (organizationId: string, signal: AbortSignal) =>
    request<OrganizationDocuments>(org(organizationId), { signal }),
  submit: (organizationId: string, form: DocumentForm, file: File) => {
    const body = new FormData();
    body.set('documentType', form.documentType);
    if (form.documentType !== 'TRANSPORT_LICENCE') body.set('subjectId', form.subjectId);
    body.set('number', form.number.trim());
    body.set('issuedOn', form.issuedOn);
    body.set('issuedBy', form.issuedBy.trim());
    if (form.expiresOn) body.set('expiresOn', form.expiresOn);
    body.set(
      'coversFixedRoute',
      String(form.documentType === 'TRANSPORT_LICENCE' && form.coversFixedRoute),
    );
    body.set('syntheticDataConfirmed', String(form.confirmed));
    body.set('file', file);
    return request<OperatingDocument>(org(organizationId), { method: 'POST', body });
  },
  file: (item: OperatingDocument) =>
    request<Blob>(org(item.organizationId) + '/' + item.id + '/file', binary),

  adminList: (page: number, status: string, documentType: string, signal: AbortSignal) =>
    request<PagedResult<OperatingDocument>>(
      admin +
        '?pageSize=20&pageNumber=' +
        page +
        (status ? '&status=' + encodeURIComponent(status) : '') +
        (documentType ? '&documentType=' + encodeURIComponent(documentType) : ''),
      { signal },
    ),
  adminWarnings: (signal: AbortSignal) =>
    request<DocumentWarning[]>(admin + '/warnings', { signal }),
  adminDetail: (id: string, signal: AbortSignal) =>
    request<DocumentDetail>(admin + '/' + encodeURIComponent(id), { signal }),
  adminFile: (item: OperatingDocument) => request<Blob>(admin + '/' + item.id + '/file', binary),
  review: (item: OperatingDocument, decision: 'Approved' | 'Rejected', note: string) =>
    request<DocumentDetail>(
      admin + '/' + item.id + '/review',
      post({ decision, note, version: item.version }),
    ),
  revoke: (item: OperatingDocument, note: string) =>
    request<DocumentDetail>(
      admin + '/' + item.id + '/revoke',
      post({ note, version: item.version }),
    ),

  /** Mã tuyến theo id: API giấy tờ chỉ giữ id vì danh mục tuyến thuộc phân hệ khác. */
  routeCodes: async (path: '/official-routes' | '/official-routes/admin', signal: AbortSignal) => {
    const codes = new Map<string, string>();
    for (let page = 1, total = 1; page <= total; page++) {
      const result = await request<PagedResult<OfficialRoute>>(
        path + '?pageSize=100&pageNumber=' + page,
        { signal },
      );
      for (const route of result.items) codes.set(route.id, route.code);
      total = result.totalPages;
    }
    return codes;
  },
};
