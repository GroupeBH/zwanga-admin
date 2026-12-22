export function rescueSupportHref(data: Record<string, unknown> | null | undefined) {
  if (data?.type !== 'rescue_support_alert') return null;
  const id = data.ticketId;
  return typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    ? '/support?ticket=' + id : '/support';
}
