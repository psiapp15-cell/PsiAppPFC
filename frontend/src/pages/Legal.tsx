import { Link } from 'react-router-dom';
import { Anchor, Container, Stack, Text, Title } from '@mantine/core';

type Section = [title: string, text: string];

// Mudou o texto? Troque também a versão em backend/src/modules/account/terms.ts.
const DOCUMENTS: Record<'terms' | 'privacy', { title: string; sections: Section[] }> = {
  terms: {
    title: 'Termos de Uso',
    sections: [
      ['1. O que é o PsiApp', 'O PsiApp é um projeto acadêmico que aproxima pacientes e psicólogos: busca de profissionais, agendamento, mensagens administrativas e registro de prontuário. A plataforma não presta atendimento psicológico nem substitui o profissional.'],
      ['2. Situações de emergência', 'O PsiApp não atende emergências. Em crise, ligue para o CVV (188) ou para o SAMU (192).'],
      ['3. Quem pode usar', 'É preciso ter 18 anos ou mais e informar dados verdadeiros. O psicólogo é responsável por manter o registro no CRP ativo e por cumprir o Código de Ética Profissional.'],
      ['4. Agendamentos', 'Toda solicitação depende do aceite do psicólogo. Cancelamentos com menos de 24 horas são permitidos e ficam registrados como tardios. Pagamentos são combinados diretamente entre as partes, fora da plataforma.'],
      ['5. Conta e segurança', 'A senha é pessoal. Após cinco tentativas erradas, o acesso é bloqueado por 15 minutos. Você pode excluir a conta quando não houver consultas futuras.'],
      ['6. Condutas proibidas', 'Não é permitido usar a plataforma para assediar, discriminar, se passar por outra pessoa ou tentar acessar dados de terceiros.'],
    ],
  },
  privacy: {
    title: 'Política de Privacidade',
    sections: [
      ['1. Dados que coletamos', 'Nome, e-mail e senha (guardada apenas como hash). Do paciente, data de nascimento e telefone. Do psicólogo, CRP, especialidade, abordagem, cidade, valor da sessão e preferências de atendimento. Também registramos consultas, mensagens e eventos de segurança.'],
      ['2. Para que usamos', 'Para criar a conta, realizar agendamentos, enviar avisos e lembretes e proteger o acesso. Não vendemos dados nem os usamos para publicidade.'],
      ['3. Prontuário', 'Os registros clínicos são dados sensíveis, gravados com criptografia e visíveis apenas ao psicólogo responsável. A administração da clínica não tem acesso a eles nem às mensagens.'],
      ['4. Por quanto tempo', 'O prontuário é guardado por no mínimo cinco anos, conforme a Resolução CFP nº 001/2009, mesmo após a exclusão da conta. Os demais dados pessoais são anonimizados na exclusão.'],
      ['5. Seus direitos', 'Em Minha conta você corrige seus dados, baixa uma cópia, pede acesso ao prontuário e exclui a conta, conforme a Lei nº 13.709/2018 (LGPD).'],
      ['6. Fornecedores', 'O sistema é hospedado no Render, usa banco de dados Neon e, quando configurado, o Resend para enviar e-mails. Parte desses serviços fica fora do Brasil.'],
      ['7. Cookies', 'Usamos somente um cookie, necessário para manter sua sessão.'],
    ],
  },
};

export function Legal({ document }: { document: 'terms' | 'privacy' }) {
  const { title, sections } = DOCUMENTS[document];
  return (
    <Container size="sm" py={48}>
      <Stack gap="lg">
        <Anchor component={Link} to="/" fz={14}>
          PsiApp
        </Anchor>
        <div>
          <Title order={1} fz={30}>
            {title}
          </Title>
          <Text fz={13} c="var(--psi-text-2)">
            Versão 1.0, de 22/12/2026
          </Text>
        </div>
        {sections.map(([heading, text]) => (
          <div key={heading}>
            <Title order={2} fz={17} mb={4}>
              {heading}
            </Title>
            <Text fz={15} lh={1.6}>
              {text}
            </Text>
          </div>
        ))}
      </Stack>
    </Container>
  );
}
