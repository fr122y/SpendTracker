// Shown when an auth or account request is rejected before an answer arrives
// (offline, DNS, server down). Distinct from the offline banner for queued
// saves, which the session-and-connectivity spec reserves.
export const NETWORK_ERROR_MESSAGE =
  'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
