import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ErrorNotice, Loading } from '../../../shared/ui';
import { EmptyRecords, PageHeader } from '../../../shared/ui/RecordLayout';
import { useAdminTrips, useOrderVerification } from '../hooks/useTransport';
import { vietnamToday } from '../models/scheduleRules';
import {
  addDays,
  crewRoleLabels,
  groupByDate,
  orderStatusLabels,
  serviceDateLabel,
  tripStatusLabels,
  vietnamDateTime,
  vietnamTime,
} from '../models/trips';
import '../transport.css';

/** Admin: xem chuyến của mọi nhà xe theo khoảng ngày (chỉ đọc). */
export function AdminTripsPage() {
  const today = vietnamToday();
  const [from, setFrom] = useState(today);
  const [status, setStatus] = useState('');
  const to = addDays(from, 6);
  const state = useAdminTrips(from, to, status);
  return (
    <>
      <PageHeader
        title="Chuyến"
        description="Theo dõi chuyến của các đơn vị vận tải; thao tác do nhà xe thực hiện."
      />
      <div className="partner-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() => setFrom(addDays(from, -7))}
        >
          ‹ Tuần trước
        </button>
        <strong>
          {serviceDateLabel(from)} – {serviceDateLabel(to)}
        </strong>
        <button
          type="button"
          className="button secondary"
          onClick={() => setFrom(addDays(from, 7))}
        >
          Tuần sau ›
        </button>
        <label>
          Trạng thái{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(tripStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {state.loading ? (
        <Loading />
      ) : !state.data ? (
        <ErrorNotice error={state.error} retry={state.reload} />
      ) : state.data.length === 0 ? (
        <EmptyRecords
          title="Không có chuyến"
          description="Không có chuyến trong khoảng ngày này."
        />
      ) : (
        groupByDate(state.data).map(([date, trips]) => (
          <section key={date} className="trip-day">
            <h3>{serviceDateLabel(date)}</h3>
            <div className="table-scroll" tabIndex={0} role="region" aria-label={'Chuyến ' + date}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Giờ</th>
                    <th scope="col">Tuyến</th>
                    <th scope="col">Xe / tổ lái</th>
                    <th scope="col">Lệnh</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.map((t) => (
                    <tr key={t.id}>
                      <td>{vietnamTime(t.departureAt)}</td>
                      <td>
                        <strong>{t.routeCode}</strong>
                        <br />
                        <small>{t.routeName}</small>
                      </td>
                      <td>
                        {t.vehiclePlate ?? '—'}
                        {t.crew.map((c) => (
                          <div key={c.driverId}>
                            <small>
                              {crewRoleLabels[c.role]}: {c.name}
                            </small>
                          </div>
                        ))}
                      </td>
                      <td>
                        {t.order ? (
                          <>
                            {t.order.number}
                            <br />
                            <small>{orderStatusLabels[t.order.status]}</small>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {tripStatusLabels[t.status]}
                        {t.delayMinutes > 0 ? <small> · trễ {t.delayMinutes}′</small> : null}
                        {t.cancelReason ? (
                          <>
                            <br />
                            <small>{t.cancelReason}</small>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}

/** Trang công khai (quét QR): kiểm tra lệnh còn hiệu lực và chuỗi ghi nhận chưa bị sửa. */
export function OrderVerifyPage() {
  const { code = '' } = useParams();
  const state = useOrderVerification(code);
  return (
    <main className="center-page">
      <section className="recovery-card">
        <h1>Kiểm tra lệnh vận chuyển</h1>
        {state.loading ? (
          <Loading />
        ) : !state.data ? (
          <ErrorNotice error={state.error} />
        ) : (
          <>
            <p>
              <strong>{state.data.number}</strong>
            </p>
            <p>
              {state.data.organizationName} · {state.data.routeName} · xe {state.data.vehiclePlate}
            </p>
            <p>Giờ xuất bến dự kiến: {vietnamDateTime(state.data.departureAt)}</p>
            <p>Trạng thái: {orderStatusLabels[state.data.status]}</p>
            {state.data.departureConfirmedAt ? (
              <p>Xuất bến (nhà xe ghi nhận): {vietnamDateTime(state.data.departureConfirmedAt)}</p>
            ) : null}
            {state.data.arrivalConfirmedAt ? (
              <p>Đến nơi (nhà xe ghi nhận): {vietnamDateTime(state.data.arrivalConfirmedAt)}</p>
            ) : null}
            <p>
              Chuỗi ghi nhận ({state.data.eventCount} sự kiện):{' '}
              <strong>{state.data.chainValid ? 'toàn vẹn' : 'phát hiện sai lệch'}</strong>
            </p>
            <p className="partner-meta">{state.data.notice}</p>
          </>
        )}
      </section>
    </main>
  );
}
