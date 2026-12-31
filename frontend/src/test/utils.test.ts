import { describe, it, expect } from 'vitest';
import { formatPrice, parseUsdInputToCentsStrict, getInitials, getStatusColor, formatRelativeTime, cn, getMediaUrl, toSafeExternalUrl } from '../utils';

describe('Utility Functions', () => {
  describe('cn (Tailwind class merger)', () => {
    it('merges class names properly', () => {
      expect(cn('px-2 py-1', 'bg-blue-500')).toBe('px-2 py-1 bg-blue-500');
    });

    it('resolves conflicting Tailwind classes', () => {
      expect(cn('p-2', 'p-4')).toBe('p-4');
    });

    it('handles conditionals and falsy values', () => {
      expect(cn('base', false && 'hidden', undefined, null, 'active')).toBe('base active');
    });
  });

  describe('formatPrice', () => {
    it('formats USD minor units (cents) correctly', () => {
      expect(formatPrice(10000)).toBe('$100.00');
      expect(formatPrice(4999)).toBe('$49.99');
      expect(formatPrice(0)).toBe('$0.00');
    });

    it('formats large minor-unit amounts with thousands commas', () => {
      expect(formatPrice(1250000)).toBe('$12,500.00');
    });
  });

  describe('parseUsdInputToCentsStrict', () => {
    it('parses valid USD inputs into exact integer cents', () => {
      expect(parseUsdInputToCentsStrict('10')).toBe(1000);
      expect(parseUsdInputToCentsStrict('10.5')).toBe(1050);
      expect(parseUsdInputToCentsStrict('10.55')).toBe(1055);
      expect(parseUsdInputToCentsStrict('0.00')).toBe(0);
    });

    it('rejects > 2 decimal places or invalid inputs without silent rounding', () => {
      expect(() => parseUsdInputToCentsStrict('10.555')).toThrow();
      expect(() => parseUsdInputToCentsStrict('-5.00')).toThrow();
      expect(() => parseUsdInputToCentsStrict('abc')).toThrow();
    });
  });

  describe('getInitials', () => {
    it('extracts two initials from full names', () => {
      expect(getInitials('John Doe')).toBe('JD');
      expect(getInitials('Alex Rivera Morales')).toBe('AR');
    });

    it('handles single names', () => {
      expect(getInitials('Sarah')).toBe('S');
    });

    it('capitalizes lowercase initials', () => {
      expect(getInitials('jane smith')).toBe('JS');
    });
  });

  describe('getStatusColor', () => {
    it('returns badge-green for successful and completed states', () => {
      expect(getStatusColor('released')).toBe('badge-green');
      expect(getStatusColor('confirmed')).toBe('badge-green');
      expect(getStatusColor('active')).toBe('badge-green');
      expect(getStatusColor('paid_out')).toBe('badge-green');
    });

    it('returns badge-red for disputed, cancelled, or failed states', () => {
      expect(getStatusColor('disputed')).toBe('badge-red');
      expect(getStatusColor('failed')).toBe('badge-red');
      expect(getStatusColor('refunded')).toBe('badge-red');
    });

    it('returns badge-blue for in_progress or under_review', () => {
      expect(getStatusColor('in_progress')).toBe('badge-blue');
      expect(getStatusColor('under_review')).toBe('badge-blue');
    });

    it('returns badge-yellow for pending or open', () => {
      expect(getStatusColor('pending_payment')).toBe('badge-yellow');
      expect(getStatusColor('open')).toBe('badge-yellow');
    });

    it('returns fallback badge-gray for unknown statuses', () => {
      expect(getStatusColor('unknown_status_xyz')).toBe('badge-gray');
    });
  });

  describe('formatRelativeTime', () => {
    it('returns "just now" for dates within 1 minute', () => {
      const now = new Date().toISOString();
      expect(formatRelativeTime(now)).toBe('just now');
    });

    it('returns minutes ago for dates within 1 hour', () => {
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      expect(formatRelativeTime(fiveMinAgo)).toBe('5m ago');
    });

    it('returns hours ago for dates within 24 hours', () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      expect(formatRelativeTime(twoHoursAgo)).toBe('2h ago');
    });
  });

  describe('getMediaUrl', () => {
    it('returns empty string for null or undefined path', () => {
      expect(getMediaUrl(null)).toBe('');
      expect(getMediaUrl(undefined)).toBe('');
      expect(getMediaUrl('')).toBe('');
    });

    it('returns absolute http and https URLs untouched', () => {
      expect(getMediaUrl('https://example.com/avatar.jpg')).toBe('https://example.com/avatar.jpg');
      expect(getMediaUrl('http://example.com/avatar.jpg')).toBe('http://example.com/avatar.jpg');
    });

    it('returns data and blob URLs untouched', () => {
      expect(getMediaUrl('data:image/png;base64,xxxx')).toBe('data:image/png;base64,xxxx');
      expect(getMediaUrl('blob:http://localhost:5173/xxxx')).toBe('blob:http://localhost:5173/xxxx');
    });

    it('resolves relative path correctly', () => {
      const res = getMediaUrl('/uploads/avatars/avatar_1.png');
      expect(res).toContain('/uploads/avatars/avatar_1.png');
    });

    it('rejects javascript:, non-image data:, svg data:, and protocol-relative URLs', () => {
      expect(getMediaUrl('javascript:alert(1)')).toBe('');
      expect(getMediaUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toBe('');
      expect(getMediaUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe('');
      expect(getMediaUrl('//evil.example/avatar.png')).toBe('');
    });
  });

  describe('toSafeExternalUrl', () => {
    it('allows valid http, https, and local /uploads/ links', () => {
      expect(toSafeExternalUrl('https://github.com/org/repo')).toBe('https://github.com/org/repo');
      expect(toSafeExternalUrl('http://example.com/demo')).toBe('http://example.com/demo');
      expect(toSafeExternalUrl('/uploads/deliverables/build.zip')).toContain('/uploads/deliverables/build.zip');
    });

    it('rejects javascript:, data:, vbscript:, file:, path-traversal, and protocol-relative URLs', () => {
      expect(toSafeExternalUrl('javascript:alert(document.domain)')).toBeNull();
      expect(toSafeExternalUrl('  JAVASCRIPT:alert(1) ')).toBeNull();
      expect(toSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(toSafeExternalUrl('vbscript:msgbox(1)')).toBeNull();
      expect(toSafeExternalUrl('file:///etc/passwd')).toBeNull();
      expect(toSafeExternalUrl('//evil.example/payload')).toBeNull();
      expect(toSafeExternalUrl('/uploads/../secret')).toBeNull();
      expect(toSafeExternalUrl('')).toBeNull();
      expect(toSafeExternalUrl(null)).toBeNull();
    });
  });
});
