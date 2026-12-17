import { Alert, Anchor, Box, Checkbox, Group, Modal, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconAlertTriangle, IconBuildingHospital, IconPhone, IconAmbulance } from '@tabler/icons-react';
import { palette } from '../../theme';
import { useAuthStore } from '../../stores/authStore';
import { useDoneToday, useSelfCareStore } from '../../stores/selfCareStore';

export const selfCareActivities = [
  {
    id: 'respiracao',
    title: 'Respiração quadrada',
    description: 'Inspire por 4 segundos, segure por 4, solte por 4 e espere 4. Repita por 2 minutos.',
  },
  {
    id: 'pausa',
    title: 'Pausa de atenção plena',
    description: 'Pare por 3 minutos e repare em 5 coisas que você vê, 4 que ouve e 3 que sente no corpo.',
  },
  {
    id: 'caminhada',
    title: 'Caminhada leve',
    description: '10 minutos ao ar livre, sem celular, prestando atenção no caminho.',
  },
  {
    id: 'gratidao',
    title: 'Diário de gratidão',
    description: 'Antes de dormir, anote três coisas boas que aconteceram hoje.',
  },
  {
    id: 'sono',
    title: 'Rotina de sono',
    description: 'Desligue as telas 30 minutos antes de deitar e tente dormir no mesmo horário.',
  },
];

interface ModalProps {
  opened: boolean;
  onClose: () => void;
}

/** Sugestões de autocuidado (conteúdo geral, não substitui o acompanhamento). */
export function ActivitiesModal({ opened, onClose }: ModalProps) {
  const userId = useAuthStore((s) => s.user?.id ?? 'anon');
  const done = useDoneToday(userId);
  const toggle = useSelfCareStore((s) => s.toggle);

  return (
    <Modal opened={opened} onClose={onClose} title="Atividades de autocuidado" radius="lg" centered size="lg">
      <Stack gap="md">
        <Text fz={13} c={palette.textSecondary}>
          Pequenas práticas para o dia a dia. Marque as que você fez hoje.
        </Text>
        {selfCareActivities.map((a) => (
          <Checkbox
            key={a.id}
            color="psiGreen"
            checked={done.includes(a.id)}
            onChange={() => toggle(userId, a.id)}
            label={<Text fw={600} fz={14}>{a.title}</Text>}
            description={a.description}
          />
        ))}
        <Text fz={12} c={palette.textSecondary}>
          {done.length} de {selfCareActivities.length} feitas hoje. Essas sugestões não substituem o acompanhamento com seu
          psicólogo.
        </Text>
      </Stack>
    </Modal>
  );
}

const resources = [
  {
    icon: IconPhone,
    title: 'CVV — Centro de Valorização da Vida',
    description: 'Ligue 188 (gratuito, 24 horas) ou converse pelo chat em cvv.org.br.',
    href: 'https://cvv.org.br',
  },
  {
    icon: IconAmbulance,
    title: 'SAMU',
    description: 'Ligue 192 em caso de emergência médica ou risco imediato.',
  },
  {
    icon: IconBuildingHospital,
    title: 'CAPS e UBS',
    description: 'A rede pública (SUS) oferece atendimento em saúde mental. Procure a unidade mais próxima.',
  },
];

/** Canais de apoio fora da plataforma: o PsiApp não é serviço de emergência. */
export function SupportResourcesModal({ opened, onClose }: ModalProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Recursos de apoio" radius="lg" centered size="lg">
      <Stack gap="md">
        <Alert color="red" variant="light" radius="md" icon={<IconAlertTriangle size={18} />}>
          O PsiApp não é um canal de emergência. Em crise ou risco, procure ajuda imediata.
        </Alert>
        {resources.map((r) => {
          const Icon = r.icon;
          return (
            <Group key={r.title} gap={12} wrap="nowrap" align="flex-start">
              <ThemeIcon size={40} radius="xl" variant="light" color="psiGreen">
                <Icon size={20} />
              </ThemeIcon>
              <Box>
                <Text fw={600} fz={14}>
                  {r.title}
                </Text>
                <Text fz={13} c={palette.textSecondary}>
                  {r.description}
                </Text>
                {r.href && (
                  <Anchor href={r.href} target="_blank" rel="noopener noreferrer" fz={13} c="psiGreen">
                    Abrir site
                  </Anchor>
                )}
              </Box>
            </Group>
          );
        })}
      </Stack>
    </Modal>
  );
}
