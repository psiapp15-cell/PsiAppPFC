import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { ProtectedRoute } from './ProtectedRoute';
import { Landing } from '../pages/Landing';
import { Login } from '../pages/Login';
import { Register } from '../pages/Register';
import { PatientDashboard } from '../pages/PatientDashboard';
import { PatientSearch } from '../pages/PatientSearch';
import { PsychologistDetail } from '../pages/PsychologistDetail';
import { PatientAppointments } from '../pages/PatientAppointments';
import { PatientMessages } from '../pages/PatientMessages';
import { PsychologistDashboard } from '../pages/PsychologistDashboard';
import { PsychologistAvailability } from '../pages/PsychologistAvailability';
import { PsychologistRequests } from '../pages/PsychologistRequests';
import { PsychologistSchedule } from '../pages/PsychologistSchedule';
import { PsychologistMessages } from '../pages/PsychologistMessages';
import { PsychologistRecord } from '../pages/PsychologistRecord';
import { Account } from '../pages/Account';
import { History } from '../pages/History';
import { ForgotPassword } from '../pages/ForgotPassword';
import { ResetPassword } from '../pages/ResetPassword';
import { RegisterClinic } from '../pages/RegisterClinic';
import { Legal } from '../pages/Legal';
import { ClinicTeam } from '../pages/ClinicTeam';
import { ClinicAgenda } from '../pages/ClinicAgenda';
import { ClinicAudit } from '../pages/ClinicAudit';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/register-clinic" element={<RegisterClinic />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/terms" element={<Legal document="terms" />} />
      <Route path="/privacy" element={<Legal document="privacy" />} />

      <Route
        element={
          <ProtectedRoute role="patient">
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/patient/dashboard" element={<PatientDashboard />} />
        <Route path="/patient/search" element={<PatientSearch />} />
        <Route
          path="/patient/psychologist/:id"
          element={<PsychologistDetail />}
        />
        <Route
          path="/patient/appointments"
          element={<Navigate to="/patient/appointments/pendentes" replace />}
        />
        <Route
          path="/patient/appointments/:status"
          element={<PatientAppointments />}
        />
        <Route path="/patient/messages" element={<PatientMessages />} />
        <Route path="/patient/history" element={<History audience="patient" />} />
        <Route path="/patient/account" element={<Account />} />
      </Route>

      <Route
        element={
          <ProtectedRoute role="clinic">
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/clinic" element={<Navigate to="/clinic/team" replace />} />
        <Route path="/clinic/team" element={<ClinicTeam />} />
        <Route path="/clinic/agenda" element={<ClinicAgenda />} />
        <Route path="/clinic/audit" element={<ClinicAudit />} />
        <Route path="/clinic/account" element={<Account />} />
      </Route>

      <Route
        element={
          <ProtectedRoute role="psychologist">
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route
          path="/psychologist"
          element={<Navigate to="/psychologist/dashboard" replace />}
        />
        <Route path="/psychologist/dashboard" element={<PsychologistDashboard />} />
        <Route
          path="/psychologist/availability"
          element={<PsychologistAvailability />}
        />
        <Route path="/psychologist/requests" element={<PsychologistRequests />} />
        <Route path="/psychologist/schedule" element={<PsychologistSchedule />} />
        <Route path="/psychologist/messages" element={<PsychologistMessages />} />
        <Route path="/psychologist/record" element={<PsychologistRecord />} />
        <Route path="/psychologist/history" element={<History audience="psychologist" />} />
        <Route path="/psychologist/account" element={<Account />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
