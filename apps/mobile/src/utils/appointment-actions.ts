export function appointmentActionRequest(
  appointmentId: string,
  action: 'confirm' | 'cancel',
  cancellationReason?: string,
) {
  return {
    method: 'put' as const,
    url: `/api/appointments/${appointmentId}/${action}`,
    data: action === 'cancel' ? { cancellationReason } : undefined,
  };
}
