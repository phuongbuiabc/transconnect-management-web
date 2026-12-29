import { useState } from 'react';
import { ErrorNotice } from '../../../shared/ui';
import { useOfficialRouteSearch } from '../hooks/useTransport';
import { officialVerificationLabels, type OfficialRoute } from '../models/transport';

export function OfficialRouteSummary({ route }: { route: OfficialRoute }) {
  return (
    <>
      <strong>{route.code}</strong> · {route.stationAName} ↔ {route.stationBName}
      {route.distanceKm ? ' · ' + route.distanceKm + ' km' : ''}
      <br />
      <small>
        {officialVerificationLabels[route.verificationStatus]} · {route.source}
        {route.status === 'Inactive' ? ' · đã ngừng chọn mới' : ''}
      </small>
    </>
  );
}

/** Chọn tuyến trong danh mục tuyến chuẩn theo mã hoặc tên bến. */
export function OfficialRoutePicker({
  value,
  onChange,
}: {
  value: OfficialRoute | null;
  onChange: (route: OfficialRoute | null) => void;
}) {
  const [query, setQuery] = useState('');
  if (value)
    return (
      <div className="official-route-picked">
        <p>
          <OfficialRouteSummary route={value} />
        </p>
        <button type="button" className="button secondary" onClick={() => onChange(null)}>
          Chọn tuyến khác
        </button>
      </div>
    );
  return (
    <div>
      <label>
        Tìm tuyến chuẩn
        <input
          type="search"
          maxLength={100}
          placeholder="Mã tuyến hoặc tên bến, ví dụ Giáp Bát"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <Results query={query} onPick={onChange} />
    </div>
  );
}

function Results({ query, onPick }: { query: string; onPick: (route: OfficialRoute) => void }) {
  const search = useOfficialRouteSearch(query);
  if (search.error) return <ErrorNotice error={search.error} />;
  if (search.loading) return <small role="status">Đang tìm…</small>;
  if (!search.items.length)
    return (
      <small role="status">
        Chưa có tuyến phù hợp trong danh mục. Liên hệ quản trị VieGo để bổ sung.
      </small>
    );
  return (
    <ul className="location-results" aria-label="Tuyến chuẩn phù hợp">
      {search.items.map((route) => (
        <li key={route.id}>
          <button
            type="button"
            className="button secondary"
            aria-label={'Chọn tuyến ' + route.code}
            onClick={() => onPick(route)}
          >
            Chọn
          </button>{' '}
          <span>
            <OfficialRouteSummary route={route} />
          </span>
        </li>
      ))}
    </ul>
  );
}
