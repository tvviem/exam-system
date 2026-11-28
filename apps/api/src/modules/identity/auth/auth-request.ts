import { isIP } from 'node:net';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AUTH_SESSION_COOKIE, KNOWN_DEVICE_COOKIE } from './auth.types';
import { KNOWN_DEVICE_TTL_MS } from './known-devices';

/** Cookie sau khi mở Phiên đăng nhập: mã phiên (ADR-0004) và mã Thiết bị quen (ADR-0010). */
export function setSessionCookies(
  reply: FastifyReply,
  session: { token: string; maxAgeSeconds: number; deviceId: string },
) {
  const guarded = {
    httpOnly: true,
    secure: true, // trình duyệt vẫn nhận cookie Secure trên http://localhost
    sameSite: 'lax',
  } as const;
  reply.setCookie(AUTH_SESSION_COOKIE, session.token, {
    ...guarded,
    path: '/',
    maxAge: session.maxAgeSeconds,
  });
  reply.setCookie(KNOWN_DEVICE_COOKIE, session.deviceId, {
    ...guarded,
    path: '/api',
    maxAge: KNOWN_DEVICE_TTL_MS / 1000,
  });
}

export const knownDeviceOf = (req: FastifyRequest): string | undefined =>
  req.cookies?.[KNOWN_DEVICE_COOKIE] || undefined;

/** Địa chỉ IP của khách, hoặc `null` nếu không phải địa chỉ hợp lệ (nhật ký lưu vào cột `inet`, giá trị rác sẽ làm lỗi). */
export function clientIpOf(req: FastifyRequest): string | null {
  return typeof req.ip === 'string' && isIP(req.ip) !== 0 ? req.ip : null;
}

export function authSessionMetaFrom(req: FastifyRequest) {
  const userAgent = req.headers['user-agent'];
  return {
    ip: clientIpOf(req),
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
    knownDevice: knownDeviceOf(req),
  };
}
