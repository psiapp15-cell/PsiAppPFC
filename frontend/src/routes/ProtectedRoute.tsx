import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { USE_MOCKS } from '../config/runtime';
import { useAuthStore } from '../stores/authStore';
import type { UserRole } from '../types';
import { homeFor } from '../utils/home';

interface ProtectedRouteProps {
  role: UserRole;
  children: ReactNode;
}

export function ProtectedRoute({ role, children }: ProtectedRouteProps) {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== role) {
    if (USE_MOCKS) return null;
    return <Navigate to={homeFor(user.role)} replace />;
  }

  return <>{children}</>;
}
