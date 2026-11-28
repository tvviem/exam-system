import { isIPv4, isIPv6 } from 'node:net';

/**
 * Mạng dùng để đếm giới hạn theo địa chỉ. IPv4 đếm từng địa chỉ. IPv6 đếm theo dải /64: một máy thường được cấp cả dải và đổi
 * địa chỉ tùy ý, đếm từng địa chỉ thì giới hạn vô hiệu. Nhật ký vẫn lưu địa chỉ đầy đủ.
 */
export function networkOf(ip: string | null): string {
  if (!ip) return 'unknown';
  const address = ip.split('%')[0] as string;
  if (isIPv4(address) || !isIPv6(address)) return address;
  const groups = groupsOf(address);
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) {
    const [high = 0, low = 0] = groups.slice(6);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
}

/** Tám nhóm 16 bit của một địa chỉ IPv6 hợp lệ (kể cả dạng viết gọn `::` và đuôi IPv4). */
function groupsOf(address: string): number[] {
  const hexTail = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) =>
    [(Number(a) << 8) | Number(b), (Number(c) << 8) | Number(d)]
      .map((group) => group.toString(16))
      .join(':'),
  );
  const [head = '', tail] = hexTail.split('::');
  const parse = (part: string) => (part ? part.split(':').map((group) => parseInt(group, 16)) : []);
  const left = parse(head);
  const right = parse(tail ?? '');
  const gap = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<number>(gap).fill(0), ...right];
}
