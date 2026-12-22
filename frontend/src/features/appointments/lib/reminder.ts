import type { AppointmentDetail } from '../api/appointments';
import { whatsappLink, whatsappNumber } from '../../estimates/lib/whatsapp';
import { dayLabel } from './calendar';
import { appointmentVehicle } from './format';

export function reminderLink(item: AppointmentDetail) {
  const phone = whatsappNumber(item.customer?.phone ?? item.contactPhone);
  if (!phone)
    return {
      error: 'Para recordar por WhatsApp, necesitás un teléfono válido.',
    };
  const address = item.workshop?.address?.trim();
  if (!address)
    return {
      error:
        'Para recordar por WhatsApp, falta configurar la dirección del taller.',
    };
  const name = (item.customer ? item.customer.name : item.contactName)?.trim();
  const vehicle = appointmentVehicle(item, '');
  const location = [address, item.workshop.locality?.trim()]
    .filter(Boolean)
    .join(', ');
  const date = dayLabel(item.date, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const message = [
    name ? '¡Hola, ' + name + '!' : '¡Hola!',
    'Te recordamos tu turno en ' +
      item.workshop.name +
      ' el ' +
      date +
      ' a las ' +
      item.start +
      ' hs.',
    vehicle ? 'Vehículo: ' + vehicle : null,
    'Dirección: ' + location,
    'Si necesitás reprogramar o cancelar, avisanos por acá. ¡Te esperamos!',
  ]
    .filter(Boolean)
    .join('\n');
  return { href: whatsappLink(phone, message) };
}
