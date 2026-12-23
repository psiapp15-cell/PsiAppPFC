
export type Modality = 'online' | 'presencial' | 'hibrido';

export interface AvailableSlot {
  id: string;
  
  date: string;
  
  weekday: string;
  
  time: string;
}

export interface Psychologist {
  id: string;
  name: string;
  
  crp: string;
  
  approach: string;
  
  specialty: string;
  rating: number;
  reviews: number;
  modality: Modality;
  
  location: string;
  
  priceMin: number;
  priceMax: number;
  description: string;
  availableSlots: AvailableSlot[];
  avatar: string;
  /** Preferências informativas (RF-009); nunca viram filtro. */
  ageRange?: string;
  careNotes?: string;
}

export interface PsychologistFilters {
  specialty: string; // '' = todas
  modality: Modality | 'all';
  location: string; // '' = todas
  
  weekday: string;
  
  maxPrice: number;
  /** Modo API: filtros por cidade e UF (o modo demonstração usa `location`). */
  city?: string;
  state?: string;
}
