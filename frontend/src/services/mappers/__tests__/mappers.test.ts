import { describe, expect, it } from 'vitest';
import { mapApiAppointment, type ApiAppointment } from '../appointmentMapper';
import { mapApiAvailability } from '../availabilityMapper';
import { kindFromType, mapApiNotification } from '../notificationMapper';
import { mapApiMessage } from '../messageMapper';
import { mapApiPsychologist } from '../psychologistMapper';
import { statusMeta } from '../../../utils/display';
import type { AppointmentStatus, Message } from '../../../types';

const apiAppointment: ApiAppointment = {
  id: 'a1',
  tenantId: 't1',
  patientId: 'pat1',
  psychologistId: 'psy1',
  availabilityId: 'av1',
  status: 'CONFIRMADA',
  // 17:00 UTC = 14:00 em São Paulo, terça-feira 15/12/2026
  scheduledAt: '2026-12-15T17:00:00.000Z',
  statusReason: null,
  lateCancellation: false,
  originAppointmentId: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  psychologist: { id: 'psy1', specialty: 'Ansiedade', user: { id: 'u_psy', name: 'Dra. Ana Costa' } },
  patient: { id: 'pat1', user: { id: 'u_pat', name: 'Camila Souza' } },
  availability: { id: 'av1', date: '2026-12-15T00:00:00.000Z', time: '14:00', modality: 'PRESENCIAL' },
};

describe('appointmentMapper', () => {
  it('converte scheduledAt (UTC) para data, hora e dia em São Paulo', () => {
    const a = mapApiAppointment(apiAppointment);
    expect(a).toMatchObject({
      id: 'a1',
      date: '2026-12-15',
      time: '14:00',
      weekday: 'Ter',
      status: 'CONFIRMADA',
      modality: 'presencial',
      psychologistId: 'psy1',
      psychologistName: 'Dra. Ana Costa',
      psychologistUserId: 'u_psy',
      patientName: 'Camila Souza',
      patientUserId: 'u_pat',
      specialty: 'Ansiedade',
    });
  });

  it('consulta perto da meia-noite não muda de dia por causa do fuso', () => {
    // 02:30 UTC do dia 16 = 23:30 do dia 15 em São Paulo
    const a = mapApiAppointment({ ...apiAppointment, scheduledAt: '2026-12-16T02:30:00.000Z' });
    expect(a).toMatchObject({ date: '2026-12-15', time: '23:30', weekday: 'Ter' });
  });

  it('carrega motivo, cancelamento tardio e reagendamento', () => {
    const a = mapApiAppointment({
      ...apiAppointment,
      status: 'CANCELADA',
      statusReason: 'Imprevisto',
      lateCancellation: true,
      originAppointmentId: 'a0',
      psychologist: { ...apiAppointment.psychologist, specialty: null },
      availability: null,
    });
    expect(a).toMatchObject({
      statusReason: 'Imprevisto',
      lateCancellation: true,
      originAppointmentId: 'a0',
      specialty: 'Psicologia clínica',
      modality: 'online',
    });
  });
});

describe('availabilityMapper (GET /scheduling/me)', () => {
  it('horário livre', () => {
    expect(
      mapApiAvailability({ id: 'av1', date: '2026-12-19T00:00:00.000Z', time: '09:00', modality: 'HIBRIDO', isBooked: false, appointments: [] })
    ).toEqual({
      id: 'av1',
      date: '2026-12-19',
      weekday: 'Sáb',
      time: '09:00',
      modality: 'hibrido',
      booked: false,
      bookedBy: undefined,
      bookedStatus: undefined,
    });
  });

  it('horário reservado mostra quem reservou', () => {
    const s = mapApiAvailability({
      id: 'av2',
      date: '2026-12-15T00:00:00.000Z',
      time: '14:00',
      modality: 'ONLINE',
      isBooked: true,
      appointments: [{ id: 'a1', status: 'PENDENTE', patient: { user: { name: 'Camila Souza' } } }],
    });
    expect(s).toMatchObject({ booked: true, bookedBy: 'Camila Souza', bookedStatus: 'PENDENTE' });
  });
});

describe('notificationMapper (type → kind)', () => {
  it.each([
    ['APPOINTMENT_REQUEST', 'request'],
    ['APPOINTMENT_CONFIRMED', 'confirm'],
    ['APPOINTMENT_REJECTED', 'reject'],
    ['APPOINTMENT_CANCELLED', 'cancel'],
    ['APPOINTMENT_EXPIRED', 'expire'],
    ['APPOINTMENT_RESCHEDULED', 'reschedule'],
    ['NEW_MESSAGE', 'message'],
    ['SYSTEM', 'system'],
    ['TIPO_NOVO_DESCONHECIDO', 'system'],
  ])('%s → %s', (type, kind) => {
    expect(kindFromType(type)).toBe(kind);
  });

  it('monta o modelo do front com a audiência informada', () => {
    expect(
      mapApiNotification(
        { id: 'n1', type: 'APPOINTMENT_CONFIRMED', title: 'Consulta confirmada', message: 'ok', read: false, createdAt: '2026-12-10T12:00:00.000Z' },
        'patient'
      )
    ).toEqual({
      id: 'n1',
      kind: 'confirm',
      title: 'Consulta confirmada',
      message: 'ok',
      read: false,
      createdAt: '2026-12-10T12:00:00.000Z',
      audience: 'patient',
    });
  });
});

describe('messageMapper', () => {
  const msg: Message = {
    id: 'm1',
    tenantId: 't1',
    senderId: 'u_pat',
    recipientId: 'u_psy',
    subject: null,
    body: 'Posso trocar para online?',
    read: false,
    createdAt: '2026-12-10T12:00:00.000Z',
    sender: { id: 'u_pat', name: 'Camila Souza', role: 'PATIENT' },
    recipient: { id: 'u_psy', name: 'Dra. Ana Costa', role: 'PSYCHOLOGIST' },
  };

  it('recebida: a outra parte é o remetente', () => {
    expect(mapApiMessage(msg, 'in')).toMatchObject({
      direction: 'in',
      counterpartName: 'Camila Souza',
      counterpartId: 'u_pat',
      subject: '(sem assunto)',
      read: false,
    });
  });

  it('enviada: a outra parte é o destinatário e já conta como lida', () => {
    expect(mapApiMessage({ ...msg, subject: 'Horário' }, 'out')).toMatchObject({
      direction: 'out',
      counterpartName: 'Dra. Ana Costa',
      counterpartId: 'u_psy',
      subject: 'Horário',
      read: true,
    });
  });
});

describe('psychologistMapper', () => {
  const profile = {
    id: 'psy1',
    tenantId: 't1',
    userId: 'u_psy',
    crp: 'CRP 06/123456',
    specialty: 'Ansiedade',
    approach: 'TCC',
    bio: null,
    user: { id: 'u_psy', name: 'Dra. Ana Costa', email: 'ana@ex.com' },
    availabilities: [{ id: 'av1', date: '2026-12-15T00:00:00.000Z', time: '14:00', modality: 'ONLINE', isBooked: false }],
  };

  it('dia da semana do horário sai da data UTC (antes mostrava o dia anterior)', () => {
    expect(mapApiPsychologist(profile).availableSlots).toEqual([
      { id: 'av1', weekday: 'Ter', date: '2026-12-15', time: '14:00' },
    ]);
  });

  it('não inventa preço nem avaliação', () => {
    expect(mapApiPsychologist(profile)).toMatchObject({ priceMin: 0, priceMax: 0, rating: 0, reviews: 0 });
  });
});

describe('statusMeta', () => {
  it('tem rótulo para todos os status da doc (17.5)', () => {
    const all: AppointmentStatus[] = [
      'PENDENTE', 'CONFIRMADA', 'RECUSADA', 'CANCELADA', 'REALIZADA', 'EXPIRADA', 'REAGENDADA', 'NAO_COMPARECEU',
    ];
    expect(all.map((s) => statusMeta[s].label)).toEqual([
      'Pendente', 'Confirmada', 'Recusada', 'Cancelada', 'Realizada', 'Expirada', 'Reagendada', 'Não compareceu',
    ]);
  });
});
