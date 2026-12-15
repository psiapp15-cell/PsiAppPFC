import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './styles/global.css';
import { theme } from './theme';
import App from './App';
import { syncMockAuthToPath } from './utils/demoAuth';
import { restoreSession } from './stores/authStore';
import { queryClient } from './queryClient';
import { API_URL, USE_MOCKS } from './config/runtime';

// Ajuda a conferir no console (F12) se o .env foi lido.
console.info(
  USE_MOCKS
    ? '[PsiApp] Modo demonstração (mocks). Para usar a API: VITE_USE_MOCKS=false em frontend/.env e reinicie o npm run dev.'
    : `[PsiApp] Modo API: ${API_URL}`
);

syncMockAuthToPath();
void restoreSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <Notifications position="top-right" />
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>
);
