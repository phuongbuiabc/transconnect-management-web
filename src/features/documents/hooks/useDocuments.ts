import { useCallback } from 'react';
import { foundationApi } from '../../foundation/api/foundationApi';
import { useFoundation } from '../../foundation/hooks/useFoundation';
import { transportApi } from '../../transport/api/transportApi';
import { documentsApi } from '../api/documentsApi';
import { missingDocuments } from '../models/documents';

/** Trang giấy tờ của chủ nhà xe: hồ sơ, cảnh báo và những giấy còn thiếu. */
export function useOrganizationDocuments(organizationId: string) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [result, registrations, vehicles, routeCodes] = await Promise.all([
        documentsApi.list(organizationId, signal),
        transportApi.registrations(organizationId, signal),
        foundationApi.vehicles(organizationId, signal),
        documentsApi.routeCodes('/official-routes', signal),
      ]);
      const coach = registrations.some(
        (item) =>
          item.serviceTypeCode === 'FIXED_ROUTE_COACH' &&
          ['Approved', 'Suspended'].includes(item.status),
      );
      const routes = coach ? await transportApi.routes(organizationId, signal) : [];
      // Tuyến chuẩn đã ngừng không còn trong danh mục tra cứu nhưng nhà xe vẫn đang dùng.
      for (const { officialRoute } of routes)
        if (officialRoute) routeCodes.set(officialRoute.id, officialRoute.code);
      return {
        ...result,
        routeCodes,
        vehicles: vehicles.filter((item) => !item.endedAt),
        missing: missingDocuments({
          organizationId,
          registrations,
          routes,
          vehicles,
          documents: result.documents,
        }),
      };
    },
    [organizationId],
  );
  return useFoundation(load);
}

export function useAdminDocuments(page: number, status: string, documentType: string) {
  const load = useCallback(
    (signal: AbortSignal) => documentsApi.adminList(page, status, documentType, signal),
    [page, status, documentType],
  );
  return useFoundation(load);
}

const loadContext = async (signal: AbortSignal) => {
  const [warnings, routeCodes] = await Promise.all([
    documentsApi.adminWarnings(signal),
    documentsApi.routeCodes('/official-routes/admin', signal),
  ]);
  return { warnings, routeCodes };
};
/** Cảnh báo và mã tuyến, tách khỏi danh sách để đổi bộ lọc không phải tải lại. */
export function useAdminDocumentContext() {
  return useFoundation(loadContext);
}

export function useAdminDocument(id: string) {
  const load = useCallback((signal: AbortSignal) => documentsApi.adminDetail(id, signal), [id]);
  return useFoundation(load);
}
