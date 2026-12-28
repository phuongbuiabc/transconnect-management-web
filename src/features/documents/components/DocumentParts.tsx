import { TransportStatus } from '../../transport/components/TransportStatus';
import {
  documentTitle,
  stateLabels,
  warningText,
  type DocumentState,
  type DocumentWarning,
  type OperatingDocument,
} from '../models/documents';

const tones: Record<DocumentState, string> = {
  Pending: 'Pending',
  Approved: 'Approved',
  Rejected: 'Rejected',
  Revoked: 'Rejected',
  Expired: 'Rejected',
  Replaced: 'Retired',
};

export function DocumentStatus({ item }: { item: OperatingDocument }) {
  return (
    <TransportStatus value={tones[item.effectiveState]} label={stateLabels[item.effectiveState]} />
  );
}

export function WarningList({
  warnings,
  routeCodes,
  showOrganization = false,
}: {
  warnings: DocumentWarning[];
  routeCodes: ReadonlyMap<string, string>;
  showOrganization?: boolean;
}) {
  if (!warnings.length) return null;
  return (
    <section className="notice error" role="region" aria-label="Giấy tờ cần chú ý">
      <strong>{warnings.length} giấy tờ cần chú ý</strong>
      <ul>
        {warnings.map((item) => (
          <li key={item.documentId}>
            {showOrganization ? (item.organizationName ?? 'Tổ chức') + ': ' : ''}
            {documentTitle(item, routeCodes)} {warningText(item)}
          </li>
        ))}
      </ul>
      <p>Chuyến đã mở và vé đã đặt vẫn giữ nguyên.</p>
    </section>
  );
}

const extensions: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
};

/** Tải file qua API có kiểm tra quyền; tên file không chứa số giấy tờ. */
export async function saveDocumentFile(
  item: OperatingDocument,
  load: (item: OperatingDocument) => Promise<Blob>,
) {
  const url = URL.createObjectURL(await load(item));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'giay-to-ban-' + item.versionNo + (extensions[item.contentType] ?? '');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
