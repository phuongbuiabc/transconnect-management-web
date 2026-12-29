import { useState } from 'react';
import { ErrorNotice, Loading } from '../../../shared/ui';
import { EmptyRecords, PageHeader, Pagination } from '../../../shared/ui/RecordLayout';
import { documentsApi } from '../api/documentsApi';
import { DocumentStatus, saveDocumentFile, WarningList } from '../components/DocumentParts';
import {
  useAdminDocument,
  useAdminDocumentContext,
  useAdminDocuments,
} from '../hooks/useDocuments';
import {
  dateLabel,
  documentTitle,
  expiryLabel,
  stateLabels,
  submittedLabel,
  typeLabels,
} from '../models/documents';
import '../../transport/transport.css';
import '../documents.css';

const statuses = ['Pending', 'Approved', 'Rejected', 'Revoked', 'Replaced'] as const;
const noCodes: ReadonlyMap<string, string> = new Map();

/** Admin: hàng chờ duyệt giấy tờ khai thác của các nhà xe (DOC-01). */
export function AdminDocumentsPage() {
  const [status, setStatus] = useState('Pending');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const state = useAdminDocuments(page, status, type);
  const context = useAdminDocumentContext();
  const codes = context.data?.routeCodes ?? noCodes;
  const items = state.data?.items ?? [];
  return (
    <>
      <PageHeader
        title="Giấy tờ khai thác"
        description="Duyệt giấy phép, thông báo khai thác tuyến và phù hiệu xe của nhà xe."
      />
      {state.error ? <ErrorNotice error={state.error} retry={state.reload} /> : null}
      {context.error ? <ErrorNotice error={context.error} retry={context.reload} /> : null}
      {selected ? (
        <DocumentDetailPanel
          key={selected}
          id={selected}
          routeCodes={codes}
          onClose={() => setSelected(null)}
          onChanged={() => {
            state.reload();
            context.reload();
          }}
        />
      ) : null}
      <section className="panel" aria-label="Danh sách giấy tờ" aria-busy={state.loading}>
        <div className="filters">
          <label>
            <span className="filter-caption">Trạng thái</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {stateLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="filter-caption">Loại giấy tờ</span>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả loại</option>
              {Object.entries(typeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {state.loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <EmptyRecords title="Không có giấy tờ phù hợp" description="Thử đổi bộ lọc." />
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng giấy tờ">
            <table>
              <thead>
                <tr>
                  <th scope="col">Nhà xe</th>
                  <th scope="col">Giấy tờ</th>
                  <th scope="col">Hạn</th>
                  <th scope="col">Ngày nộp</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.organizationName ?? '—'}</td>
                    <td>
                      <strong>{documentTitle(item, codes)}</strong>
                      <br />
                      <small>
                        Số {item.number} · bản {item.versionNo}
                      </small>
                    </td>
                    <td>{expiryLabel(item.expiresOn)}</td>
                    <td className="document-date">{submittedLabel(item.submittedAt)}</td>
                    <td>
                      <DocumentStatus item={item} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={'Mở giấy ' + item.number}
                        onClick={() => setSelected(item.id)}
                      >
                        Mở
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Pagination
        page={page}
        totalPages={state.data?.totalPages ?? 1}
        total={state.data?.totalRecords ?? 0}
        loading={state.loading}
        onChange={setPage}
      />
      <WarningList warnings={context.data?.warnings ?? []} routeCodes={codes} showOrganization />
    </>
  );
}

function DocumentDetailPanel({
  id,
  routeCodes,
  onClose,
  onChanged,
}: {
  id: string;
  routeCodes: ReadonlyMap<string, string>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const state = useAdminDocument(id);
  const [note, setNote] = useState('');
  const item = state.data?.document;
  const reason = note.trim();
  function act(action: () => Promise<unknown>) {
    void state.mutate(action).then((ok) => {
      if (!ok) return;
      setNote('');
      onChanged();
    });
  }
  return (
    <section className="panel document-detail" aria-label="Chi tiết giấy tờ">
      {state.error ? <ErrorNotice error={state.error} retry={state.reload} /> : null}
      {state.loading ? <Loading /> : null}
      {item ? (
        <div className="partner-form">
          <h2>{documentTitle(item, routeCodes)}</h2>
          <p>
            <DocumentStatus item={item} /> {item.organizationName} · Bản {item.versionNo}
          </p>
          <p>
            Số <strong>{item.number}</strong>, {item.issuedBy} cấp {dateLabel(item.issuedOn)}. Hạn:{' '}
            {expiryLabel(item.expiresOn)}.
            {item.documentType === 'TRANSPORT_LICENCE'
              ? item.coversFixedRoute
                ? ' Nhà xe khai có loại hình tuyến cố định.'
                : ' Nhà xe khai không có loại hình tuyến cố định.'
              : ''}
          </p>
          {item.reviewNote ? <p>Ghi chú duyệt: {item.reviewNote}</p> : null}
          {item.revokeReason ? <p>Lý do thu hồi: {item.revokeReason}</p> : null}
          {state.data && state.data.history.length > 1 ? (
            <ul className="transport-history" aria-label="Các phiên bản">
              {state.data.history.map((old) => (
                <li key={old.id}>
                  Bản {old.versionNo} · {stateLabels[old.effectiveState]} · số {old.number}
                  {old.revokeReason || old.reviewNote
                    ? ' · ' + (old.revokeReason ?? old.reviewNote)
                    : ''}
                </li>
              ))}
            </ul>
          ) : null}
          {item.status === 'Pending' || item.status === 'Approved' ? (
            <label>
              {item.status === 'Pending' ? 'Ghi chú (bắt buộc khi từ chối)' : 'Lý do thu hồi'}
              <input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          ) : null}
          {item.status === 'Approved' ? (
            <p className="partner-meta">
              Thu hồi chỉ chặn việc mới. Chuyến đã mở và vé đã đặt vẫn giữ nguyên.
            </p>
          ) : null}
          <div className="partner-actions">
            {item.status === 'Pending' ? (
              <>
                <button
                  type="button"
                  className="button primary"
                  disabled={state.busy}
                  onClick={() => act(() => documentsApi.review(item, 'Approved', reason))}
                >
                  Duyệt hồ sơ
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={state.busy || !reason}
                  onClick={() => act(() => documentsApi.review(item, 'Rejected', reason))}
                >
                  Từ chối
                </button>
              </>
            ) : null}
            {item.status === 'Approved' ? (
              <button
                type="button"
                className="button secondary"
                disabled={state.busy || !reason}
                onClick={() => act(() => documentsApi.revoke(item, reason))}
              >
                Thu hồi
              </button>
            ) : null}
            <button
              type="button"
              className="button secondary"
              disabled={state.busy}
              onClick={() =>
                void saveDocumentFile(item, documentsApi.adminFile).catch((failure) =>
                  state.mutate(() => Promise.reject(failure)),
                )
              }
            >
              Tải file
            </button>
            <button type="button" className="button secondary" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
