import { Alert, Badge, Code, Text, Tooltip } from '@mantine/core';
import { IconFlask } from '@tabler/icons-react';
import { USE_MOCKS } from '../../config/runtime';

/**
 * Deixa claro quando o front está no modo demonstração (VITE_USE_MOCKS diferente
 * de "false"). Nesse modo nada vai para a API: login, consultas e mensagens são
 * simulados em memória e somem ao recarregar a página.
 */
export function DemoModeAlert() {
  if (!USE_MOCKS) return null;
  return (
    <Alert color="yellow" variant="light" radius="md" icon={<IconFlask size={18} />} title="Modo demonstração">
      <Text fz={13}>
        Dados simulados, sem API. Para usar o backend, crie <Code>frontend/.env</Code> com{' '}
        <Code>VITE_USE_MOCKS=false</Code> e reinicie o <Code>npm run dev</Code>.
      </Text>
    </Alert>
  );
}

/** Selo fixo no canto da tela (não ocupa espaço no cabeçalho). */
export function DemoModeBadge() {
  if (!USE_MOCKS) return null;
  return (
    <Tooltip label="Dados simulados, sem API. Para usar o backend: VITE_USE_MOCKS=false em frontend/.env" withArrow position="top-end">
      <Badge
        color="yellow"
        variant="filled"
        radius="sm"
        size="lg"
        leftSection={<IconFlask size={14} />}
        style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 200, boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}
      >
        Modo demonstração
      </Badge>
    </Tooltip>
  );
}
