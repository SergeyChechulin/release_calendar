export interface DeptRef {
  id: number;
  name: string;
  icon: string;
  color: string;
}

export interface DeptMember {
  id: number;
  login: string;
  displayName: string;
  isActive: boolean;
}

export interface Department extends DeptRef {
  sortOrder: number;
  members: DeptMember[];
}

export interface User {
  id: number;
  login: string;
  displayName: string;
  role: 'admin' | 'user';
  isActive: boolean;
  authSource: string;
  departments: DeptRef[];
}

export interface EventItem {
  id: number;
  title: string;
  startAt: string;
  durationMinutes: number;
  projectUrl: string | null;
  notes: string | null;
  department: DeptRef;
  impacts: DeptRef[];
  createdBy: string | null;
  updatedAt: string;
  canEdit: boolean;
}

export interface Holiday {
  date: string;
  kind: 'holiday' | 'workday';
  name: string;
}

export interface AppSettings {
  timezone: string;
  notificationsEnabled: boolean;
}

export interface BootstrapData {
  user: User;
  departments: Department[];
  settings: AppSettings;
  holidays: Holiday[];
}

export interface EventInput {
  title: string;
  departmentId: number;
  startDate: string;
  startTime: string;
  durationMinutes: number;
  projectUrl: string;
  notes: string;
  impactDepartmentIds: number[];
}

export type CalendarMode = 'all' | 'mine' | 'impact';
