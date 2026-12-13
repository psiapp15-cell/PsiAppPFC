import type { ApiUserRole } from './auth';

/** Mensagem crua da API (GET /messages, GET /messages/sent, POST /messages). */
export interface Message {
  id: string;
  tenantId: string;
  senderId: string;
  recipientId: string;
  subject?: string | null;
  body: string;
  read: boolean;
  createdAt: string;
  sender?: { id: string; name: string; role: ApiUserRole };
  recipient?: { id: string; name: string; role: ApiUserRole };
}

export interface SendMessageRequest {
  recipientId: string;
  subject?: string;
  body: string;
}

/** Mensagem pronta para a tela (caixa de entrada ou enviadas). */
export interface MessageItem {
  id: string;
  direction: 'in' | 'out';
  /** Nome da outra parte (remetente na entrada, destinatário nas enviadas). */
  counterpartName: string;
  counterpartId: string;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  priority: 'normal' | 'alta';
}

/** Pessoa com quem o usuário pode trocar mensagens (RNE-020). */
export interface MessageContact {
  id: string;
  name: string;
  role: 'PATIENT' | 'PSYCHOLOGIST';
}

/** Comunicado administrativo do modo demonstração (mocks). */
export interface AdminMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  priority: 'normal' | 'alta';
}
