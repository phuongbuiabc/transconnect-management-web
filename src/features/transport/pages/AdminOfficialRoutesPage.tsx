import { useState } from 'react';
import { ErrorNotice, Loading } from '../../../shared/ui';
import { Icon } from '../../../shared/ui/Icon';
import { EmptyRecords, PageHeader, Pagination } from '../../../shared/ui/RecordLayout';
import { transportApi } from '../api/transportApi';
import { TransportStatus } from '../components/TransportStatus';
import { useAdminOfficialRoutes, useSharedLocationSearch } from '../hooks/useTransport';
import {
  officialVerificationLabels,
  type OfficialRoute,
  type OfficialRouteInput,
  type OfficialRouteVerification,
} from '../models/transport';
import '../transport.css';

/** Admin: danh mục tuyến chuẩn dùng chung (NET-01). Nhà xe chỉ được chọn, không được sửa. */
export function AdminOfficialRoutesPage() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<OfficialRoute | null | undefined>();
  const [toggling, setToggling] = useState<OfficialRoute | null>(null);
  const [note, setNote] = useState('');
  const state = useAdminOfficialRoutes(page, query.trim(), status);
  const items = state.data?.items ?? [];
  return (
    <>
      <PageHeader
        title="Tuyến chuẩn"
        description="Danh mục tuyến liên tỉnh dùng chung để nhà xe chọn và để đối chiếu quyền khai thác."
        action={
          <button type="button" className="button primary" onClick={() => setEditing(null)}>
            <Icon name="plus" />
            Thêm tuyến chuẩn
          </button>
        }
      />
      {state.error ? <ErrorNotice error={state.error} retry={state.reload} /> : null}
      {editing !== undefined ? (
        <OfficialRouteForm
          key={editing?.id ?? 'new'}
          initial={editing}
          busy={state.busy}
          onCancel={() => setEditing(undefined)}
          onSave={(input) =>
            void state
              .mutate(() => transportApi.saveOfficialRoute(input, editing))
              .then((ok) => ok && setEditing(undefined))
          }
        />
      ) : null}
      {toggling ? (
        <form
          className="panel partner-form"
          onSubmit={(e) => {
            e.preventDefault();
            void state
              .mutate(() =>
                transportApi.setOfficialRouteActive(
                  toggling,
                  toggling.status !== 'Active',
                  note.trim(),
                ),
              )
              .then((ok) => {
                if (ok) {
                  setToggling(null);
                  setNote('');
                }
              });
          }}
        >
          <h2>
            {toggling.status === 'Active' ? 'Ngừng' : 'Dùng lại'} tuyến {toggling.code}
          </h2>
          <p className="notice">
            {toggling.status === 'Active'
              ? 'Nhà xe không chọn mới được tuyến này. Tuyến, lịch và chuyến đang có vẫn giữ nguyên.'
              : 'Nhà xe sẽ chọn lại được tuyến này.'}
          </p>
          <label>
            Lý do
            <input
              required={toggling.status === 'Active'}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="partner-actions">
            <button className="button primary" disabled={state.busy}>
              Xác nhận
            </button>
            <button type="button" className="button secondary" onClick={() => setToggling(null)}>
              Hủy
            </button>
          </div>
        </form>
      ) : null}
      <section className="panel" aria-label="Danh mục tuyến chuẩn" aria-busy={state.loading}>
        <div className="filters">
          <label className="search-label">
            <span className="filter-caption">Tìm tuyến</span>
            <span className="search-control">
              <Icon name="search" />
              <input
                type="search"
                maxLength={100}
                placeholder="Mã tuyến hoặc tên bến…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </span>
          </label>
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
              <option value="Active">Đang dùng</option>
              <option value="Inactive">Đã ngừng</option>
            </select>
          </label>
        </div>
        {state.loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <EmptyRecords title="Chưa có tuyến phù hợp" />
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng tuyến chuẩn">
            <table>
              <thead>
                <tr>
                  <th scope="col">Mã tuyến</th>
                  <th scope="col">Hai bến</th>
                  <th scope="col">Cự ly</th>
                  <th scope="col">Nguồn</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((route) => (
                  <tr key={route.id}>
                    <td>
                      <strong>{route.code}</strong>
                      <br />
                      <small>{route.name}</small>
                    </td>
                    <td>
                      {route.stationAName} ↔ {route.stationBName}
                    </td>
                    <td>{route.distanceKm ? route.distanceKm + ' km' : '—'}</td>
                    <td>
                      {route.source}
                      <br />
                      <small>{officialVerificationLabels[route.verificationStatus]}</small>
                    </td>
                    <td>
                      <TransportStatus
                        value={route.status}
                        label={route.status === 'Active' ? 'Đang dùng' : 'Đã ngừng'}
                      />
                    </td>
                    <td>
                      <div className="partner-actions">
                        <button
                          type="button"
                          className="button secondary"
                          aria-label={'Sửa tuyến ' + route.code}
                          onClick={() => setEditing(route)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="button secondary"
                          aria-label={
                            (route.status === 'Active' ? 'Ngừng tuyến ' : 'Dùng lại tuyến ') +
                            route.code
                          }
                          onClick={() => setToggling(route)}
                        >
                          {route.status === 'Active' ? 'Ngừng' : 'Dùng lại'}
                        </button>
                      </div>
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
    </>
  );
}

interface Station {
  id: string;
  name: string;
}

function OfficialRouteForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: OfficialRoute | null;
  busy: boolean;
  onSave: (input: OfficialRouteInput) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [a, setA] = useState<Station | null>(
    initial ? { id: initial.stationALocationId, name: initial.stationAName } : null,
  );
  const [b, setB] = useState<Station | null>(
    initial ? { id: initial.stationBLocationId, name: initial.stationBName } : null,
  );
  const [distance, setDistance] = useState(initial?.distanceKm?.toString() ?? '');
  const [source, setSource] = useState(initial?.source ?? '');
  const [verification, setVerification] = useState<OfficialRouteVerification>(
    initial?.verificationStatus ?? 'HistoricalNotVerified',
  );
  return (
    <form
      className="panel partner-form"
      aria-label={initial ? 'Sửa tuyến chuẩn' : 'Thêm tuyến chuẩn'}
      onSubmit={(e) => {
        e.preventDefault();
        if (a && b)
          onSave({
            code: code.trim(),
            name: name.trim(),
            stationALocationId: a.id,
            stationBLocationId: b.id,
            distanceKm: distance ? Number(distance) : null,
            source: source.trim(),
            verificationStatus: verification,
          });
      }}
    >
      <h2>{initial ? 'Sửa tuyến ' + initial.code : 'Thêm tuyến chuẩn'}</h2>
      <p className="partner-meta">
        Mã có dạng 2936.1105.A: hai mã tỉnh (số nhỏ đứng trước), mã bến của từng tỉnh, ký tự hành
        trình. Bến phải có mã bến ở mục Địa điểm.
      </p>
      <div className="form-row">
        <label>
          Mã tuyến
          <input
            required
            maxLength={20}
            placeholder="2936.1105.A"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label>
          Tên tuyến
          <input required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Cự ly (km)
          <input
            type="number"
            min={1}
            max={5000}
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
          />
        </label>
      </div>
      <div className="form-row">
        <StationField label="Bến thứ nhất" value={a} onChange={setA} />
        <StationField label="Bến thứ hai" value={b} onChange={setB} />
      </div>
      <div className="form-row">
        <label>
          Nguồn văn bản
          <input
            required
            maxLength={500}
            placeholder="Số quyết định, ngày ban hành"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </label>
        <label>
          Trạng thái đối chiếu
          <select
            value={verification}
            onChange={(e) => setVerification(e.target.value as OfficialRouteVerification)}
          >
            {Object.entries(officialVerificationLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="partner-actions">
        <button className="button primary" disabled={busy || !a || !b}>
          {busy ? 'Đang lưu…' : 'Lưu tuyến chuẩn'}
        </button>
        <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>
          Đóng
        </button>
      </div>
    </form>
  );
}

function StationField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Station | null;
  onChange: (station: Station | null) => void;
}) {
  const [query, setQuery] = useState('');
  const search = useSharedLocationSearch(query);
  if (value)
    return (
      <div>
        <span className="filter-caption">{label}</span>
        <p>
          <strong>{value.name}</strong>
        </p>
        <button type="button" className="button secondary" onClick={() => onChange(null)}>
          Đổi {label.toLowerCase()}
        </button>
      </div>
    );
  const stations = search.items.filter((item) => item.stationCode);
  return (
    <div>
      <label>
        {label}
        <input
          type="search"
          placeholder="Gõ ít nhất 2 ký tự tên bến"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {search.error ? <ErrorNotice error={search.error} /> : null}
      {stations.length ? (
        <ul className="location-results">
          {stations.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="button secondary"
                aria-label={'Chọn ' + item.name}
                onClick={() => {
                  onChange({ id: item.id, name: item.name });
                  setQuery('');
                }}
              >
                Chọn
              </button>{' '}
              <strong>{item.name}</strong> · mã {item.stationCode}
            </li>
          ))}
        </ul>
      ) : query.trim().length >= 2 && !search.loading ? (
        <small role="status">Không thấy bến đã có mã. Thêm mã bến ở mục Địa điểm.</small>
      ) : null}
    </div>
  );
}
