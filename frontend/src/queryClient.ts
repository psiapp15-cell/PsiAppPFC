import { QueryClient } from '@tanstack/react-query';

/** Cliente único do TanStack Query. Limpo no logout para não vazar dados entre usuários. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 401 é tratado pelo apiClient (renovação); não adianta repetir erros de regra.
      retry: (failureCount, error) => {
        const status = (error as { status?: number } | null)?.status;
        if (status !== undefined && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
    },
  },
});
