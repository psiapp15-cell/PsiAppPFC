import { ActionIcon, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { IconMoon, IconSun } from '@tabler/icons-react';

/** Alterna entre modo claro e noturno. A escolha fica salva no localStorage pelo Mantine. */
export function ColorSchemeToggle({ size = 42 }: { size?: number }) {
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme('light', { getInitialValueInEffect: false });
  const isDark = computed === 'dark';
  const label = isDark ? 'Ativar modo claro' : 'Ativar modo noturno';

  return (
    <Tooltip label={label} withArrow>
      <ActionIcon
        variant="subtle"
        radius="xl"
        size={size}
        color="gray"
        aria-label={label}
        onClick={() => setColorScheme(isDark ? 'light' : 'dark')}
      >
        {isDark ? <IconSun size={20} /> : <IconMoon size={20} />}
      </ActionIcon>
    </Tooltip>
  );
}
