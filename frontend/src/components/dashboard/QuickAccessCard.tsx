import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, SimpleGrid, Text, UnstyledButton } from '@mantine/core';
import {
  IconActivity,
  IconBook2,
  IconCalendarEvent,
  IconMessage,
  type Icon,
} from '@tabler/icons-react';
import { ActivitiesModal, SupportResourcesModal } from './SelfCareModals';
import classes from './QuickAccessCard.module.css';

type Action = { kind: 'route'; to: string } | { kind: 'modal'; modal: 'activities' | 'resources' };

type Item = {
  label: string;
  icon: Icon;
  bg: string;
  fg: string;
  action: Action;
};

const items: Item[] = [
  { label: 'Mensagens', icon: IconMessage, bg: '#E7F0E8', fg: '#4F8A5E', action: { kind: 'route', to: '/patient/messages' } },
  { label: 'Minhas consultas', icon: IconCalendarEvent, bg: '#E6F0F1', fg: '#3E8488', action: { kind: 'route', to: '/patient/appointments' } },
  { label: 'Exercícios', icon: IconActivity, bg: '#F5ECDC', fg: '#C79A3F', action: { kind: 'modal', modal: 'activities' } },
  { label: 'Recursos de apoio', icon: IconBook2, bg: '#EFEAF7', fg: '#7B6BA8', action: { kind: 'modal', modal: 'resources' } },
];

export function QuickAccessCard() {
  const navigate = useNavigate();
  const [modal, setModal] = useState<'activities' | 'resources' | null>(null);

  return (
    <Box className="psi-card" p="lg">
      <Text fw={700} fz={16} mb="md">
        Acesso Rápido
      </Text>
      <SimpleGrid cols={2} spacing={12}>
        {items.map((item) => {
          const Icon = item.icon;
          const { action } = item;
          return (
            <UnstyledButton
              key={item.label}
              className={classes.tile}
              onClick={() => (action.kind === 'route' ? navigate(action.to) : setModal(action.modal))}
            >
              <Box
                className={classes.iconWrap}
                style={{ '--tile-bg': item.bg, '--tile-fg': item.fg } as CSSProperties}
              >
                <Icon size={22} color={item.fg} stroke={1.8} />
              </Box>
              <Text fz={12} fw={500} ta="center">
                {item.label}
              </Text>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      <ActivitiesModal opened={modal === 'activities'} onClose={() => setModal(null)} />
      <SupportResourcesModal opened={modal === 'resources'} onClose={() => setModal(null)} />
    </Box>
  );
}
