import { describe, expect, it } from 'vitest';
import { networkOf } from './rate-key';

describe('mạng dùng để đếm giới hạn theo địa chỉ', () => {
  it('IPv4 giữ nguyên; không có địa chỉ thì "unknown"', () => {
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf(null)).toBe('unknown');
  });

  it('IPv6 gộp theo dải /64: một máy đổi địa chỉ trong dải vẫn là một', () => {
    const net = '2001:db8:1:2::/64';
    expect(networkOf('2001:db8:1:2::1')).toBe(net);
    expect(networkOf('2001:0DB8:0001:0002:ffff:ffff:ffff:ffff')).toBe(net);
    expect(networkOf('2001:db8:1:2:abcd::')).toBe(net);
    expect(networkOf('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::1')).toBe('0:0:0:0::/64');
  });

  it('IPv4 viết dạng IPv6 được đếm như IPv4; hậu tố vùng bị bỏ', () => {
    expect(networkOf('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('::FFFF:cb00:7107')).toBe('203.0.113.7');
    expect(networkOf('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('chuỗi lạ giữ nguyên để vẫn bị đếm', () => {
    expect(networkOf('khong-phai-ip')).toBe('khong-phai-ip');
  });
});
