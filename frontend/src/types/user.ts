
/** `clinic` é o ADMIN da API: administração da clínica (RF-023). */
export type UserRole = 'patient' | 'psychologist' | 'clinic';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
}

export interface LinkedPatient {
  id: string;
  name: string;
  avatar: string;
  
  focus: string;
  
  since: string;
  sessions: number;
}
