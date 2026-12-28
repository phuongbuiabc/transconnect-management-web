import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorNotice, Loading } from '../../../shared/ui';
import { EmptyRecords } from '../../../shared/ui/RecordLayout';
import { documentsApi } from '../api/documentsApi';
import { useOrganizationDocuments } from '../hooks/useDocuments';
import {
  currentDocuments,
  dateLabel,
  documentTitle,
  expiryLabel,
  type DocumentType,
  type OperatingDocument,
} from '../models/documents';
import { DocumentStatus, saveDocumentFile, WarningList } from './DocumentParts';
import { DocumentSubmitForm } from './DocumentSubmitForm';
import '../../transport/transport.css';
import '../documents.css';

/** Giấy tờ khai thác của nhà xe (DOC-01). Chỉ chủ nhà xe xem và nộp. */
export function DocumentsWorkspace({ organizationId }: { organizationId: string }) {
  const state = useOrganizationDocuments(organizationId);
  const [showOld, setShowOld] = useState(false);
  const [preset, setPreset] = useState<{
    documentType: DocumentType;
    subjectId: string;
    revision: number;
  }>({ documentType: 'TRANSPORT_LICENCE', subjectId: '', revision: 0 });
  const [fileError, setFileError] = useState<unknown>(null);
  const formRef = useRef<HTMLDivElement>(null);

  function prepare(documentType: DocumentType, subjectId: string) {
    setPreset((current) => ({ documentType, subjectId, revision: current.revision + 1 }));
    formRef.current?.scrollIntoView({ block: 'start' });
    formRef.current?.focus();
  }
  function download(item: OperatingDocument) {
    setFileError(null);
    saveDocumentFile(item, documentsApi.file).catch(setFileError);
  }

  const data = state.data;
  const documents = data ? (showOld ? data.documents : currentDocuments(data.documents)) : [];
  const pending = new Set(
    data?.documents
      .filter((item) => item.status === 'Pending')
      .map((item) => item.documentType + item.subjectId),
  );
  return (
    <>
      {state.error ? <ErrorNotice error={state.error} retry={state.reload} /> : null}
      {fileError ? <ErrorNotice error={fileError} /> : null}
      {state.loading ? <Loading /> : null}
      {data ? (
        <>
          <WarningList warnings={data.warnings} routeCodes={data.routeCodes} />
          {data.missing.length ? (
            <section className="panel" aria-label="Giấy tờ cần bổ sung">
              <h2>Cần bổ sung</h2>
              <p className="partner-meta">
                Tuyến và chuyến đang có vẫn chạy bình thường. Tuyến đã gắn mã cần đủ giấy trước khi
                công bố hoặc phân công xe mới.
              </p>
              <ul className="missing-documents">
                {data.missing.map((item) => (
                  <li key={item.text}>
                    {item.text}{' '}
                    {item.documentType ? (
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={'Nộp giấy: ' + item.text}
                        onClick={() => prepare(item.documentType!, item.subjectId ?? '')}
                      >
                        Nộp giấy
                      </button>
                    ) : (
                      <Link className="button secondary" to="/partner/routes">
                        Gắn mã ở mục Tuyến
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="panel" aria-label="Giấy tờ đã nộp">
            <div className="filters">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={showOld}
                  onChange={(e) => setShowOld(e.target.checked)}
                />
                Hiện cả các bản cũ
              </label>
            </div>
            {documents.length === 0 ? (
              <EmptyRecords
                title="Chưa nộp giấy tờ nào"
                description="Nộp giấy phép kinh doanh vận tải trước, rồi tới giấy theo tuyến và xe."
              />
            ) : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng giấy tờ">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Giấy tờ</th>
                      <th scope="col">Số, nơi cấp</th>
                      <th scope="col">Hạn</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{documentTitle(item, data.routeCodes)}</strong>
                          <br />
                          <small>Bản {item.versionNo}</small>
                        </td>
                        <td>
                          {item.number}
                          <br />
                          <small>
                            {item.issuedBy} · cấp {dateLabel(item.issuedOn)}
                          </small>
                        </td>
                        <td>{expiryLabel(item.expiresOn)}</td>
                        <td>
                          <DocumentStatus item={item} />
                          {item.revokeReason || item.reviewNote ? (
                            <>
                              <br />
                              <small>{item.revokeReason ?? item.reviewNote}</small>
                            </>
                          ) : null}
                        </td>
                        <td>
                          <div className="partner-actions">
                            <button
                              type="button"
                              className="button secondary"
                              aria-label={'Tải file giấy ' + item.number}
                              onClick={() => download(item)}
                            >
                              Tải file
                            </button>
                            {pending.has(item.documentType + item.subjectId) ? null : (
                              <button
                                type="button"
                                className="button secondary"
                                aria-label={'Nộp bản mới thay giấy ' + item.number}
                                onClick={() =>
                                  prepare(
                                    item.documentType,
                                    item.documentType === 'TRANSPORT_LICENCE' ? '' : item.subjectId,
                                  )
                                }
                              >
                                Nộp bản mới
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
      {/* Form nằm ngoài phần tải lại để không mất dữ liệu đang nhập khi nộp bị lỗi. */}
      <div ref={formRef} tabIndex={-1}>
        <DocumentSubmitForm
          key={preset.revision}
          initial={preset}
          routeCodes={data?.routeCodes ?? new Map()}
          vehicles={data?.vehicles ?? []}
          busy={state.busy || state.loading}
          onSubmit={(form, file) =>
            void state
              .mutate(() => documentsApi.submit(organizationId, form, file))
              .then(
                (ok) =>
                  ok &&
                  setPreset((current) => ({
                    documentType: 'TRANSPORT_LICENCE',
                    subjectId: '',
                    revision: current.revision + 1,
                  })),
              )
          }
        />
      </div>
    </>
  );
}
