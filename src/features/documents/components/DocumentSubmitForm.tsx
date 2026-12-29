import { useState } from 'react';
import type { Vehicle } from '../../foundation/models/foundation';
import { OfficialRoutePicker } from '../../transport/components/OfficialRoutePicker';
import type { OfficialRoute } from '../../transport/models/transport';
import {
  formProblems,
  typeLabels,
  vietnamToday,
  type DocumentForm,
  type DocumentType,
} from '../models/documents';

export function DocumentSubmitForm({
  initial,
  routeCodes,
  vehicles,
  busy,
  onSubmit,
}: {
  initial: { documentType: DocumentType; subjectId: string };
  routeCodes: ReadonlyMap<string, string>;
  vehicles: Vehicle[];
  busy: boolean;
  onSubmit: (form: DocumentForm, file: File) => void;
}) {
  const [form, setForm] = useState<DocumentForm>({
    ...initial,
    number: '',
    issuedOn: '',
    issuedBy: '',
    expiresOn: '',
    coversFixedRoute: true,
    confirmed: false,
  });
  const [route, setRoute] = useState<OfficialRoute | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const set = (values: Partial<DocumentForm>) => setForm((current) => ({ ...current, ...values }));
  const today = vietnamToday();
  const problems = formProblems(form, file, today);
  const started = Boolean(form.number || form.issuedBy || form.issuedOn || file);
  // Mở từ lời nhắc hoặc "Nộp bản mới": đã biết tuyến nhưng chưa có bản ghi đầy đủ của danh mục.
  const presetRoute = !route && form.subjectId ? routeCodes.get(form.subjectId) : undefined;
  return (
    <form
      className="panel partner-form"
      aria-label="Nộp giấy tờ"
      onSubmit={(e) => {
        e.preventDefault();
        if (file && !problems.length) onSubmit(form, file);
      }}
    >
      <h2>Nộp giấy tờ</h2>
      <p className="partner-meta">
        Chỉ dùng giấy tờ giả lập, không tải giấy tờ thật lên. VieGo duyệt hồ sơ trên hệ thống, không
        thay cơ quan cấp phép.
      </p>
      <label>
        Loại giấy tờ
        <select
          value={form.documentType}
          onChange={(e) => {
            set({ documentType: e.target.value as DocumentType, subjectId: '' });
            setRoute(null);
          }}
        >
          {Object.entries(typeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {form.documentType === 'ROUTE_PERMIT' ? (
        presetRoute ? (
          <div>
            <p>
              Tuyến <strong>{presetRoute}</strong>
            </p>
            <button
              type="button"
              className="button secondary"
              onClick={() => set({ subjectId: '' })}
            >
              Chọn tuyến khác
            </button>
          </div>
        ) : (
          <OfficialRoutePicker
            value={route}
            onChange={(value) => {
              setRoute(value);
              set({ subjectId: value?.id ?? '' });
            }}
          />
        )
      ) : null}
      {form.documentType === 'VEHICLE_BADGE' ? (
        <label>
          Xe
          <select value={form.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
            <option value="">Chọn xe</option>
            {vehicles.map((item) => (
              <option key={item.vehicleId} value={item.vehicleId}>
                {item.registrationPlate}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {form.documentType === 'TRANSPORT_LICENCE' ? (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.coversFixedRoute}
            onChange={(e) => set({ coversFixedRoute: e.target.checked })}
          />
          Giấy phép có ghi loại hình vận tải khách theo tuyến cố định
        </label>
      ) : null}
      <div className="form-row">
        <label>
          Số giấy tờ
          <input
            maxLength={100}
            value={form.number}
            onChange={(e) => set({ number: e.target.value })}
          />
        </label>
        <label>
          Nơi cấp
          <input
            maxLength={255}
            value={form.issuedBy}
            onChange={(e) => set({ issuedBy: e.target.value })}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Ngày cấp
          <input
            type="date"
            max={today}
            value={form.issuedOn}
            onChange={(e) => set({ issuedOn: e.target.value })}
          />
        </label>
        <label>
          Ngày hết hạn{form.documentType === 'VEHICLE_BADGE' ? '' : ' (nếu giấy có ghi)'}
          <input
            type="date"
            value={form.expiresOn}
            onChange={(e) => set({ expiresOn: e.target.value })}
          />
        </label>
      </div>
      <label>
        File giả lập (PDF, PNG, JPEG, tối đa 8 MB)
        <input
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={form.confirmed}
          onChange={(e) => set({ confirmed: e.target.checked })}
        />
        Tôi xác nhận file chỉ chứa dữ liệu giả lập
      </label>
      {started && problems.length ? (
        <ul className="partner-meta" aria-label="Còn thiếu">
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
      <div className="partner-actions">
        <button className="button primary" disabled={busy || problems.length > 0}>
          {busy ? 'Đang nộp…' : 'Nộp giấy tờ'}
        </button>
      </div>
    </form>
  );
}
