import type { roleTagEnum } from '../identity.schema';

export type RoleTag = (typeof roleTagEnum.enumValues)[number];

export interface AuthenticatedUser {
  id: string;
  username: string | null;
  email: string | null;
  code: string | null;
  fullName: string;
  isAdmin: boolean;
  roleTags: RoleTag[];
  mustChangePassword: boolean;
}

export const AUTH_SESSION_COOKIE = 'exam_sid';
/** Cookie mã Thiết bị quen (ADR-0010). Khác cookie Thiết bị dự thi (`exam_did`). */
export const KNOWN_DEVICE_COOKIE = 'exam_kd';
