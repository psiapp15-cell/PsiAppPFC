import type { Message, MessageItem } from '../../types';

/** Mensagem da API → item da tela. `direction` diz de que lado o usuário está. */
export function mapApiMessage(m: Message, direction: 'in' | 'out'): MessageItem {
  const counterpart = direction === 'in' ? m.sender : m.recipient;
  return {
    id: m.id,
    direction,
    counterpartName: counterpart?.name ?? (direction === 'in' ? 'Remetente' : 'Destinatário'),
    counterpartId: counterpart?.id ?? (direction === 'in' ? m.senderId : m.recipientId),
    subject: m.subject?.trim() || '(sem assunto)',
    body: m.body,
    date: m.createdAt,
    read: direction === 'out' ? true : m.read,
    priority: 'normal',
  };
}
