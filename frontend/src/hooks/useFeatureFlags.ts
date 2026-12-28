import { useQuery } from '@tanstack/react-query';
import { configApi } from '@/api';

export interface FeatureFlags {
  ipCertificateEnabled: boolean;
  assessmentsEnabled: boolean;
  nonStripePayoutsEnabled: boolean;
  milestonesEnabled: boolean;
  blindReviewAutoRevealEnabled: boolean;
  topRatedAutoPromotionEnabled: boolean;
  customSplitDisputesEnabled: boolean;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  ipCertificateEnabled: false,
  assessmentsEnabled: false,
  nonStripePayoutsEnabled: false,
  milestonesEnabled: false,
  blindReviewAutoRevealEnabled: false,
  topRatedAutoPromotionEnabled: false,
  customSplitDisputesEnabled: false,
};

export function useFeatureFlags(): FeatureFlags {
  const { data } = useQuery({
    queryKey: ['feature-flags'],
    queryFn: async () => {
      const res = await configApi.getFeatures();
      return (res.data?.data ?? DEFAULT_FEATURE_FLAGS) as FeatureFlags;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  return { ...DEFAULT_FEATURE_FLAGS, ...(data || {}) };
}
