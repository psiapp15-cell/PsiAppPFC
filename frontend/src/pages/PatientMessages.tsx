import { PageSkeleton } from '../components/layout/PageSkeleton';
import { MessagesCenter } from '../components/messages/MessagesCenter';

export function PatientMessages() {
  return (
    <PageSkeleton
      title="Mensagens"
      subtitle="Converse com os psicólogos com quem você tem consulta para alinhar horários e detalhes do atendimento."
    >
      <MessagesCenter audience="patient" />
    </PageSkeleton>
  );
}
