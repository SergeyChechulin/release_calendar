import type {
  AppSettings,
  BootstrapData,
  Department,
  EventInput,
  EventItem,
  Holiday,
  User,
} from '../types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `Ошибка ${res.status}`;
    let code = 'error';
    try {
      const data = await res.json();
      if (data?.error?.message) message = data.error.message;
      if (data?.error?.code) code = data.error.code;
    } catch {
      /* пустой ответ */
    }
    throw new ApiError(res.status, message, code);
  }
  return (await res.json()) as T;
}

export const api = {
  login: (login: string, password: string) =>
    request<{ user: User }>('POST', '/auth/login', { login, password }),
  logout: () => request<{ ok: true }>('POST', '/auth/logout'),
  bootstrap: () => request<BootstrapData>('GET', '/bootstrap'),

  events: (from: string, to: string) =>
    request<{ events: EventItem[] }>('GET', `/events?from=${from}&to=${to}`),
  searchEvents: (query: string) =>
    request<{ events: EventItem[]; total: number }>(
      'GET',
      `/events/search?q=${encodeURIComponent(query)}`
    ),
  eventConflicts: (input: {
    departmentId: number;
    startDate: string;
    startTime: string;
    durationMinutes: number;
    excludeEventId?: number;
  }) => request<{ conflicts: EventItem[] }>('POST', '/events/conflicts', input),
  createEvent: (input: EventInput) => request<{ event: EventItem }>('POST', '/events', input),
  updateEvent: (id: number, input: EventInput) =>
    request<{ event: EventItem }>('PATCH', `/events/${id}`, input),
  moveEvent: (id: number, date: string, startTime: string) =>
    request<{ event: EventItem }>('POST', `/events/${id}/move`, { date, startTime }),
  deleteEvent: (id: number) => request<{ ok: true }>('DELETE', `/events/${id}`),

  createDepartment: (input: { name: string; icon: string; color: string }) =>
    request<{ department: Department }>('POST', '/departments', input),
  updateDepartment: (
    id: number,
    input: { name?: string; icon?: string; color?: string; sortOrder?: number }
  ) => request<{ department: Department }>('PATCH', `/departments/${id}`, input),
  setDepartmentMembers: (id: number, userIds: number[]) =>
    request<{ department: Department }>('PUT', `/departments/${id}/members`, { userIds }),
  deleteDepartment: (id: number) => request<{ ok: true }>('DELETE', `/departments/${id}`),

  users: () => request<{ users: User[] }>('GET', '/users'),
  createUser: (input: {
    login: string;
    displayName: string;
    password: string;
    role: 'admin' | 'user';
    departmentIds: number[];
  }) => request<{ user: User }>('POST', '/users', input),
  updateUser: (
    id: number,
    input: {
      displayName?: string;
      role?: 'admin' | 'user';
      isActive?: boolean;
      password?: string;
      departmentIds?: number[];
    }
  ) => request<{ user: User }>('PATCH', `/users/${id}`, input),

  holidays: () => request<{ holidays: Holiday[] }>('GET', '/holidays'),
  createHoliday: (input: { date: string; kind: 'holiday' | 'workday'; name: string }) =>
    request<{ holiday: Holiday }>('POST', '/holidays', input),
  deleteHoliday: (date: string) => request<{ ok: true }>('DELETE', `/holidays/${date}`),

  settings: () => request<{ settings: AppSettings }>('GET', '/settings'),
  updateSettings: (input: { notificationsEnabled?: boolean }) =>
    request<{ settings: AppSettings }>('PATCH', '/settings', input),
};
