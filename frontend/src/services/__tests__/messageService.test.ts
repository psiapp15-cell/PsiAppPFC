import { describe, expect, it } from 'vitest';
import { listContacts, listInbox, listSent, markMessageRead, sendMessage } from '../messageService';
import { listNotifications } from '../notificationService';

/** Modo demonstração: cada perfil tem a sua caixa (antes as enviadas eram uma lista única). */
describe('mensagens (modo demonstração)', () => {
  it('mensagem da Camila chega como RECEBIDA para a Dra. Ana e como ENVIADA para a Camila', async () => {
    const [ana] = await listContacts('patient');
    expect(ana.name).toBe('Dra. Ana Costa');

    const sent = await sendMessage({ recipientId: ana.id, body: 'Mensagem teste.' }, 'patient');
    expect(sent).toMatchObject({ direction: 'out', counterpartName: 'Dra. Ana Costa' });

    const anaInbox = await listInbox('psychologist');
    expect(anaInbox.find((m) => m.id === sent.id)).toMatchObject({
      direction: 'in',
      counterpartName: 'Camila Souza',
      read: false,
    });
    expect((await listSent('psychologist')).some((m) => m.id === sent.id)).toBe(false);

    expect((await listSent('patient')).some((m) => m.id === sent.id)).toBe(true);
    expect((await listInbox('patient')).some((m) => m.id === sent.id)).toBe(false);

    await markMessageRead(sent.id);
    expect((await listInbox('psychologist')).find((m) => m.id === sent.id)?.read).toBe(true);
  });

  it('destinatário recebe notificação de nova mensagem', async () => {
    const [camila] = await listContacts('psychologist');
    await sendMessage({ recipientId: camila.id, subject: 'Confirmação', body: 'Até amanhã!' }, 'psychologist');
    const notifs = await listNotifications('patient');
    expect(notifs[0]).toMatchObject({ kind: 'message', title: 'Nova mensagem' });
  });

  it('comunicados da equipe continuam na caixa da psicóloga', async () => {
    const inbox = await listInbox('psychologist');
    expect(inbox.some((m) => m.counterpartName === 'Equipe PsiApp')).toBe(true);
  });
});
