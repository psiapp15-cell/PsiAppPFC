import { useState } from 'react';
import { Box, Button, RingProgress, Stack, Text } from '@mantine/core';
import { ActivitiesModal, selfCareActivities } from './SelfCareModals';
import { useAuthStore } from '../../stores/authStore';
import { useDoneToday } from '../../stores/selfCareStore';
import { palette } from '../../theme';

/** Mensagem conforme o progresso do dia. */
export function selfCareMessage(done: number, total: number): { title: string; hint: string } {
  if (done === 0) {
    return { title: 'Comece seu dia', hint: 'Escolha uma atividade simples para cuidar de você hoje.' };
  }
  if (done < total) {
    return { title: 'Você está indo bem!', hint: 'Continue assim com seus hábitos de autocuidado.' };
  }
  return { title: 'Dia completo!', hint: 'Você fez todas as atividades de hoje. Parabéns!' };
}

export function SelfCareJourneyCard() {
  const [open, setOpen] = useState(false);
  const userId = useAuthStore((s) => s.user?.id ?? 'anon');
  const done = useDoneToday(userId).length;
  const total = selfCareActivities.length;
  const pct = (done / total) * 100;
  const { title, hint } = selfCareMessage(done, total);

  return (
    <Box className="psi-card" p="lg" h="100%">
      <Text fw={700} fz={16} mb="md">
        Jornada de Autocuidado
      </Text>

      <Stack align="center" gap={6}>
        <RingProgress
          size={132}
          thickness={11}
          roundCaps
          sections={[{ value: pct, color: 'psiGreen' }]}
          label={
            <Box ta="center">
              <Text fw={800} fz={30} c={palette.greenDark} lh={1}>
                {done}
              </Text>
              <Text fz={12} c={palette.textSecondary}>
                de {total} hoje
              </Text>
            </Box>
          }
        />
        <Text fw={700} fz={15} mt={4}>
          {title}
        </Text>
        <Text fz={12} c={palette.textSecondary} ta="center" px="sm">
          {hint}
        </Text>
        <Button variant="light" color="psiGreen" radius="xl" mt="sm" fullWidth onClick={() => setOpen(true)}>
          Ver atividades
        </Button>
      </Stack>
      <ActivitiesModal opened={open} onClose={() => setOpen(false)} />
    </Box>
  );
}
