export type EntryType = 'Visit' | 'Call';

export type UserRole = 'rep' | 'manager';

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  email: string;
  territory?: string;
}

export interface AuthStatusResponse {
  managerConfigured: boolean;
  managerCount: number;
  managerEnvOverride: boolean;
  repCount: number;
}

export type Language = 'en' | 'ur';

export type ViewTab = 'log' | 'weekly' | 'manager' | 'settings' | 'android';

export type ActivityFilter = 'All' | 'Visit' | 'Call' | 'Follow-up';

export type DayName =
  | 'Sunday'
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday';

export interface GeoPos {
  lat: number;
  lng: number;
  acc: number;
  t: number;
}

export interface VisitEntry {
  id: string;
  type: EntryType;
  doctor: string;
  clinic: string;
  notes: string;
  prods: string[];
  photo: string | null;
  pos: GeoPos | null;
  follow_up: boolean;
  time: string;
  updated_at?: string;
}

export type PlannedDoctorTuple = [doctor: string, clinic: string, time: string];

export interface PlanGroup {
  d: Exclude<DayName, 'Sunday'>;
  a: string;
  l: PlannedDoctorTuple[];
}

export interface Targets {
  visits: number;
  calls: number;
}

export interface ManagerRepSummary {
  rep_id: string;
  rep_name: string;
  email?: string;
  territory?: string;
  total: number;
  all_time?: number;
  visits: number;
  calls: number;
  follow_ups: number;
  last_sync_at?: string | null;
}

export interface ManagerTargetRow {
  rep_id: string;
  rep_name: string;
  visits_target: number;
  calls_target: number;
  updated_at: string;
}

export interface ManagerRecentRow {
  id: string;
  rep_id: string;
  rep_name: string;
  doctor: string;
  clinic: string;
  type: EntryType;
  follow_up: boolean;
  prods: string[];
  notes?: string;
  photo?: string | null;
  lat: number | null;
  lng: number | null;
  acc?: number | null;
  created_at: string;
}

export interface ManagerRepDirectoryItem {
  id: string;
  name: string;
  email: string;
  territory: string;
  created_at: string;
}

export interface ManagerDbMeta {
  totalEntries: number;
  totalReps: number;
  totalTargets: number;
  lastUpdatedAt: string;
  fileSizeBytes: number;
}

export interface ManagerDbEvent {
  id: string;
  event: string;
  summary: string;
  timestamp: string;
}

export interface ManagerAccountItem {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

export type WhatsAppTargetMode = 'group' | 'manager';

export interface WhatsAppGroupConfig {
  group_name: string;
  invite_url: string;
  default_target: WhatsAppTargetMode;
  has_webhook?: boolean;
  updated_at?: string;
  updated_by?: string;
}

export interface ManagerDashboardData {
  reps: ManagerRepSummary[];
  targets: ManagerTargetRow[];
  recent: ManagerRecentRow[];
  directory: ManagerRepDirectoryItem[];
  managers?: ManagerAccountItem[];
  whatsapp_group?: WhatsAppGroupConfig | null;
  dbMeta?: ManagerDbMeta;
}
