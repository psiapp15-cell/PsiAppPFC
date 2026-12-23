import type { ReactNode } from 'react';
import { Box, Group, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { palette } from '../../theme';

interface StatCardProps {
  icon: ReactNode;
  color: string;
  value: number | string;
  label: string;
  onClick?: () => void;
}

export function StatCard({ icon, color, value, label, onClick }: StatCardProps) {
  const content = (
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <Box>
        <Text fz={34} fw={800} lh={1}>
          {value}
        </Text>
        <Text fz={13} c={palette.textSecondary} mt={6}>
          {label}
        </Text>
      </Box>
      <ThemeIcon variant="light" color={color} radius="xl" size={48}>
        {icon}
      </ThemeIcon>
    </Group>
  );
  // Botão de verdade quando há ação: funciona com Enter e Espaço.
  return onClick ? (
    <UnstyledButton className="psi-card" p="lg" onClick={onClick}>
      {content}
    </UnstyledButton>
  ) : (
    <Box className="psi-card" p="lg">
      {content}
    </Box>
  );
}
