import type { NorthstarState } from './northstar';

export function northstarRecords(state: NorthstarState) {
  const tickets = state.deliveries.filter((entry) => entry.reason === 'ticket_created');
  return {
    contacts: tickets.length ? [{ id: 'contact-1', phone: '+***0101' }] : [],
    tickets,
    handoffs: state.deliveries.filter((entry) => entry.reason !== 'ticket_created'),
  };
}
