import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ErrorNotice, Loading } from '../../../shared/ui';
import { EmptyRecords, PageHeader, Pagination } from '../../../shared/ui/RecordLayout';
import { useAdminTrips, useOrderVerification } from '../hooks/useTransport';
import { vietnamToday } from '../models/scheduleRules';
import {
  TRIP_LIST_LIMIT,
  addDays,
  crewRoleLabels,
  groupByDate,
  orderStatusLabels,
  serviceDateLabel,
  tripPage,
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
  const [page, setPage] = useState(1);
  const to = addDays(from, 6);
  const state = useAdminTrips(from, to, status);
  const list = tripPage(state.data ?? [], page);
  const show = (nextFrom: string, nextStatus: string) => {
    setFrom(nextFrom);
    setStatus(nextStatus);
    setPage(1);
  };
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
          onClick={() => show(addDays(from, -7), status)}
        >
          ‹ Tuần trước
        </button>
        <strong>
          {serviceDateLabel(from)} – {serviceDateLabel(to)}
        </strong>
        <button
          type="button"
          className="button secondary"
          onClick={() => show(addDays(from, 7), status)}
        >
          Tuần sau ›
        </button>
        <label>
          Trạng thái{' '}
          <select value={status} onChange={(e) => show(from, e.target.value)}>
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
        groupByDate(list.rows).map(([date, trips]) => (
          <section key={date} className="trip-day">
            <h3>{serviceDateLabel(date)}</h3>
            <div className="table-scroll" tabIndex={0} role="region" aria-label={'Chuyến ' + date}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Giờ</th>
                    <th scope="col">Nhà xe</th>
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
                      <td>{t.organizationName ?? '—'}</td>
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
      {state.data?.length ? (
        <Pagination
          page={list.page}
          totalPages={list.totalPages}
          total={state.data.length}
          loading={state.loading}
          onChange={setPage}
        />
      ) : null}
      {(state.data?.length ?? 0) >= TRIP_LIST_LIMIT ? (
        <p role="status">
          Chỉ hiện {TRIP_LIST_LIMIT} chuyến đầu của khoảng ngày này. Lọc thêm để xem phần còn lại.
        </p>
      ) : null}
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
