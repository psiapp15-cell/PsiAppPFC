import { NavLink, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Box,
  Group,
  Menu,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useState } from 'react';
import { notifications } from '@mantine/notifications';
import {
  IconBrandMantine,
  IconChevronDown,
  IconDownload,
  IconKey,
  IconLogout,
  IconUserCircle,
} from '@tabler/icons-react';
import { useAuthStore } from '../../stores/authStore';
import { palette } from '../../theme';
import classes from './Topbar.module.css';
import { NotificationBell } from './NotificationBell';
import { ChangePasswordModal } from './ChangePasswordModal';
import { exportMyData } from '../../services/authService';
import { downloadText } from '../../utils/download';
import { errorMessage } from '../../services/http';
import { ColorSchemeToggle } from '../common/ColorSchemeToggle';

const patientNav = [
  { label: 'Início', to: '/patient/dashboard' },
  { label: 'Minhas consultas', to: '/patient/appointments' },
  { label: 'Encontrar psicólogos', to: '/patient/search' },
  { label: 'Mensagens', to: '/patient/messages' },
];

const psychologistNav = [
  { label: 'Painel', to: '/psychologist/dashboard' },
  { label: 'Solicitações', to: '/psychologist/requests' },
  { label: 'Agenda', to: '/psychologist/schedule' },
  { label: 'Disponibilidade', to: '/psychologist/availability' },
  { label: 'Mensagens', to: '/psychologist/messages' },
  { label: 'Prontuário', to: '/psychologist/record' },
];

const clinicNav = [
  { label: 'Equipe', to: '/clinic/team' },
  { label: 'Agenda', to: '/clinic/agenda' },
  { label: 'Auditoria', to: '/clinic/audit' },
];

const NAV = { patient: patientNav, psychologist: psychologistNav, clinic: clinicNav };

export function Topbar() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const navItems = NAV[user?.role ?? 'patient'];
  const [passwordOpen, setPasswordOpen] = useState(false);

  // LGPD (direito de acesso): baixa a cópia dos próprios dados em JSON.
  async function downloadMyData() {
    try {
      const data = await exportMyData();
      downloadText(
        `psiapp-meus-dados-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(data, null, 2),
        'application/json'
      );
    } catch (err) {
      notifications.show({ color: 'red', title: 'Não foi possível exportar', message: errorMessage(err) });
    }
  }

  return (
    <Box className={classes.topbar}>
      <Group gap={48} wrap="nowrap" style={{ flex: 1 }}>
        <Group gap={10} wrap="nowrap" className={classes.logo}>
          <Box className={classes.logoMark}>
            <IconBrandMantine size={22} stroke={2} />
          </Box>
          <Text fw={800} fz={22} c={palette.greenDark}>
            PsiApp
          </Text>
        </Group>

        <Group gap={6} wrap="nowrap" className={classes.nav}>
          {navItems.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.to !== '/patient/appointments'}
              className={({ isActive }) =>
                `${classes.navItem} ${isActive ? classes.navItemActive : ''}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </Group>
      </Group>

      <Group gap={14} wrap="nowrap">
        <ColorSchemeToggle />
        {user && user.role !== 'clinic' && <NotificationBell audience={user.role} />}

        <Menu position="bottom-end" radius="md" shadow="md" width={200}>
          <Menu.Target>
            <UnstyledButton className={classes.profile}>
              <Avatar src={user?.avatar} radius="xl" size={40}>
                {user?.name.charAt(0)}
              </Avatar>
              <Box visibleFrom="lg" style={{ lineHeight: 1.2 }}>
                <Text fw={600} fz={13}>
                  {user?.name}
                </Text>
                <Text fz={11} c={palette.textSecondary}>
                  {user?.email}
                </Text>
              </Box>
              <IconChevronDown size={16} color={palette.textSecondary} />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<IconUserCircle size={16} />}
              onClick={() => navigate(`/${user?.role ?? 'patient'}/account`)}
            >
              Minha conta
            </Menu.Item>
            <Menu.Item leftSection={<IconKey size={16} />} onClick={() => setPasswordOpen(true)}>
              Alterar senha
            </Menu.Item>
            <Menu.Item leftSection={<IconDownload size={16} />} onClick={downloadMyData}>
              Baixar meus dados
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item
              leftSection={<IconLogout size={16} />}
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              Sair
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      <ChangePasswordModal opened={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </Box>
  );
}
