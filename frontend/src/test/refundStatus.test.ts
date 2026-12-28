import { describe, it, expect } from 'vitest';
import { getRefundStatusMeta } from '@/utils';

describe('getRefundStatusMeta', () => {
  it('maps NONE to neutral non-complete state', () => {
    const meta = getRefundStatusMeta('NONE');
    expect(meta.code).toBe('NONE');
    expect(meta.label).toBe('No refund');
    expect(meta.badgeClass).toBe('badge-gray');
    expect(meta.isComplete).toBe(false);
  });

  it('maps PENDING_STRIPE_REFUND to honest pending copy and non-complete state', () => {
    const meta = getRefundStatusMeta('PENDING_STRIPE_REFUND');
    expect(meta.code).toBe('PENDING_STRIPE_REFUND');
    expect(meta.label).toBe('Refund pending');
    expect(meta.description).toBe(
      'Refund approved and being sent to your card; this can take several business days.',
    );
    expect(meta.badgeClass).toBe('badge-yellow');
    expect(meta.isComplete).toBe(false);
  });

  it('maps REFUNDED to complete state confirmed by Stripe', () => {
    const meta = getRefundStatusMeta('REFUNDED');
    expect(meta.code).toBe('REFUNDED');
    expect(meta.label).toBe('Refunded');
    expect(meta.badgeClass).toBe('badge-green');
    expect(meta.isComplete).toBe(true);
  });

  it('maps FAILED to retry-needed copy and non-complete state', () => {
    const meta = getRefundStatusMeta('FAILED');
    expect(meta.code).toBe('FAILED');
    expect(meta.label).toBe('Refund failed');
    expect(meta.description).toBe('Refund failed, retry needed.');
    expect(meta.badgeClass).toBe('badge-red');
    expect(meta.isComplete).toBe(false);
  });

  it('normalizes lowercase and whitespace safely', () => {
    expect(getRefundStatusMeta(' pending_stripe_refund ').code).toBe('PENDING_STRIPE_REFUND');
    expect(getRefundStatusMeta('refunded').isComplete).toBe(true);
  });

  it.each([undefined, null, '', '   ', 'PROCESSING', 'UNKNOWN_STATUS'])(
    'maps missing or unknown status (%j) to neutral Status unavailable, never success',
    (input) => {
      const meta = getRefundStatusMeta(input);
      expect(meta.code).toBe('UNKNOWN');
      expect(meta.label).toBe('Status unavailable');
      expect(meta.badgeClass).toBe('badge-gray');
      expect(meta.isComplete).toBe(false);
    },
  );
});
