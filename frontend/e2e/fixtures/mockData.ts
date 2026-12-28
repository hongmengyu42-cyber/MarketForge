// Deterministic API fixtures for Phase 1 Playwright Wave 1 baselines.
// Fixed timestamp anchor: 2026-12-01T12:00:00Z.

export const FIXED_NOW_ISO = '2026-12-01T12:00:00Z';

export const mockFeatureFlagsAllOff = {
  ipCertificateEnabled: false,
  assessmentsEnabled: false,
  nonStripePayoutsEnabled: false,
  milestonesEnabled: false,
  blindReviewAutoRevealEnabled: false,
  topRatedAutoPromotionEnabled: false,
  customSplitDisputesEnabled: false,
};

export const mockBuyer = {
  id: 101,
  name: 'Alex Mercer',
  email: 'alex@marketforge.test',
  avatarUrl: null,
  emailVerifiedAt: '2026-11-01T10:00:00Z',
  isAdmin: false,
  isSeller: false,
  createdAt: '2026-10-15T08:00:00Z',
};

export const mockSeller = {
  id: 202,
  name: 'Maya Lin',
  displayName: 'Maya Lin',
  email: 'maya@marketforge.test',
  avatarUrl: null,
  emailVerifiedAt: '2026-10-01T10:00:00Z',
  isAdmin: false,
  isSeller: true,
  createdAt: '2026-09-10T08:00:00Z',
};

export const mockListing = {
  id: 501,
  slug: 'fullstack-spring-react-mvp',
  title: 'Build a Full-Stack Spring Boot & React MVP',
  description:
    'Production-ready web application with PostgreSQL, JWT authentication, Stripe escrow checkout, and automated tests.',
  priceAmount: 25000,
  currency: 'usd',
  deliveryDays: 5,
  revisionsIncluded: 2,
  status: 'active',
  skills: ['React', 'TypeScript', 'Spring Boot', 'PostgreSQL'],
  ratingAvg: 4.9,
  reviewsCount: 18,
  ordersCount: 24,
  imageUrl: null,
  category: { id: 1, name: 'Web Development', slug: 'web-development' },
  seller: {
    id: mockSeller.id,
    userId: mockSeller.id,
    displayName: mockSeller.displayName,
    name: mockSeller.name,
    bio: 'Senior full-stack engineer focused on reliable SaaS marketplaces.',
    ratingAvg: 4.9,
    reviewsCount: 18,
    completedOrdersCount: 24,
    isTopRated: false,
    onboardingStatus: 'active',
    responseTimeHours: 2,
  },
  createdAt: '2026-11-01T09:00:00Z',
};

export function buildOrderFixture(
  id: number,
  status: string,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    orderNumber: `MF-2026-${String(id).padStart(4, '0')}`,
    status,
    refundStatus: 'NONE',
    amountTotal: 25000,
    platformFeeAmount: 2500,
    sellerPayoutAmount: 22500,
    currency: 'usd',
    createdAt: '2026-11-28T10:00:00Z',
    expectedDeliveryAt: '2026-12-03T12:00:00Z',
    requirements: 'Provide repo access, brand colors, and acceptance checklist.',
    requirementsSubmittedAt: status === 'pending_payment' ? null : '2026-11-28T11:00:00Z',
    deliveredAt:
      status === 'delivered' || status === 'revision_requested' || status === 'disputed'
        ? '2026-11-30T14:00:00Z'
        : null,
    autoReleaseAt: status === 'delivered' ? '2026-12-03T14:00:00Z' : null,
    listing: {
      id: mockListing.id,
      title: mockListing.title,
      slug: mockListing.slug,
      deliveryDays: mockListing.deliveryDays,
      categoryName: 'Web Development',
    },
    buyer: {
      id: mockBuyer.id,
      name: mockBuyer.name,
      email: mockBuyer.email,
    },
    seller: {
      id: mockSeller.id,
      name: mockSeller.name,
      displayName: mockSeller.displayName,
      email: mockSeller.email,
    },
    deliveries:
      status === 'delivered' || status === 'revision_requested' || status === 'disputed'
        ? [
            {
              id: 700 + id,
              version: 1,
              notes: 'Implemented API endpoints, React workspace UI, and integration test suite.',
              sourceUrl: 'https://example.com/demo-build',
              attachments: ['https://example.com/deliverable-notes.pdf'],
              createdAt: '2026-11-30T14:00:00Z',
            },
          ]
        : [],
    milestones: [],
    statusTransitions: [
      {
        id: 1,
        fromStatus: null,
        toStatus: 'PENDING_PAYMENT',
        reason: 'Order created',
        triggeredByName: mockBuyer.name,
        createdAt: '2026-11-28T10:00:00Z',
      },
      ...(status !== 'pending_payment'
        ? [
            {
              id: 2,
              fromStatus: 'PENDING_PAYMENT',
              toStatus: 'IN_PROGRESS',
              reason: 'Payment captured into escrow',
              triggeredByName: mockBuyer.name,
              createdAt: '2026-11-28T10:15:00Z',
            },
          ]
        : []),
      ...(status === 'delivered' || status === 'revision_requested' || status === 'disputed'
        ? [
            {
              id: 3,
              fromStatus: 'IN_PROGRESS',
              toStatus: 'DELIVERED',
              reason: 'Seller submitted delivery v1',
              triggeredByName: mockSeller.name,
              createdAt: '2026-11-30T14:00:00Z',
            },
          ]
        : []),
      ...(status === 'revision_requested'
        ? [
            {
              id: 4,
              fromStatus: 'DELIVERED',
              toStatus: 'REVISION_REQUESTED',
              reason: 'Please adjust mobile spacing on checkout summary',
              triggeredByName: mockBuyer.name,
              createdAt: '2026-12-01T08:00:00Z',
            },
          ]
        : []),
      ...(status === 'disputed'
        ? [
            {
              id: 4,
              fromStatus: 'DELIVERED',
              toStatus: 'DISPUTED',
              reason: 'Deliverable missing agreed webhook verification tests',
              triggeredByName: mockBuyer.name,
              createdAt: '2026-12-01T09:00:00Z',
            },
          ]
        : []),
    ],
    dispute:
      status === 'disputed'
        ? {
            id: 901,
            reason: 'Missing webhook verification tests',
            description: 'The delivery does not include the signed webhook test coverage listed in scope.',
            status: 'open',
            createdAt: '2026-12-01T09:00:00Z',
          }
        : undefined,
    ...extra,
  };
}

export const mockOrders: Record<number, ReturnType<typeof buildOrderFixture>> = {
  1001: buildOrderFixture(1001, 'pending_payment'),
  1002: buildOrderFixture(1002, 'in_progress'),
  1003: buildOrderFixture(1003, 'delivered'),
  1004: buildOrderFixture(1004, 'revision_requested'),
  1005: buildOrderFixture(1005, 'disputed'),
  1006: buildOrderFixture(1006, 'refunded', {
    refundStatus: 'PENDING_STRIPE_REFUND',
    statusTransitions: [
      {
        id: 1,
        fromStatus: null,
        toStatus: 'PENDING_PAYMENT',
        reason: 'Order created',
        triggeredByName: mockBuyer.name,
        createdAt: '2026-11-28T10:00:00Z',
      },
      {
        id: 2,
        fromStatus: 'PENDING_PAYMENT',
        toStatus: 'IN_PROGRESS',
        reason: 'Payment captured into escrow',
        triggeredByName: mockBuyer.name,
        createdAt: '2026-11-28T10:15:00Z',
      },
      {
        id: 3,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'REFUNDED',
        reason: 'Admin approved refund (pending Stripe settlement)',
        triggeredByName: 'ADMIN:1',
        createdAt: '2026-12-01T10:00:00Z',
      },
    ],
  }),
};

export const mockWallet = {
  availableBalance: 45000,
  pendingClearance: 22500,
  inEscrow: 25000,
  lifetimeEarnings: 142500,
  totalWithdrawn: 75000,
  totalSpent: 50000,
  stripeConnected: true,
  stripeAccountId: 'acct_test_marketforge01',
  defaultPayoutMethod: 'STRIPE_CONNECT',
  transactions: [
    {
      id: 'tx-1',
      type: 'ESCROW_CAPTURE',
      title: 'Order #MF-2026-1002 funded into escrow',
      amount: -25000,
      status: 'HELD_IN_ESCROW',
      orderNumber: 'MF-2026-1002',
      orderId: 1002,
      date: '2026-11-28T10:15:00Z',
    },
    {
      id: 'tx-2',
      type: 'ESCROW_RELEASE',
      title: 'Escrow payout released — #MF-2026-0998',
      amount: 45000,
      status: 'COMPLETED',
      orderNumber: 'MF-2026-0998',
      orderId: 998,
      date: '2026-11-25T16:30:00Z',
    },
    {
      id: 'tx-3',
      type: 'WITHDRAWAL',
      title: 'Stripe Connect Express transfer',
      amount: -30000,
      status: 'COMPLETED',
      date: '2026-11-20T09:00:00Z',
    },
  ],
  payoutRequests: [
    {
      id: 41,
      amount: 30000,
      payoutMethod: 'STRIPE_CONNECT',
      destinationDetails: 'Stripe Connect ••••01',
      status: 'COMPLETED',
      transactionReference: 'tr_test_0001',
      processedAt: '2026-11-20T09:05:00Z',
      createdAt: '2026-11-20T09:00:00Z',
    },
  ],
};

export const mockDispute = {
  id: 901,
  orderId: 1005,
  orderNumber: 'MF-2026-1005',
  orderAmount: 25000,
  currency: 'usd',
  listingTitle: mockListing.title,
  listingSlug: mockListing.slug,
  buyerId: mockBuyer.id,
  buyerName: mockBuyer.name,
  sellerId: mockSeller.id,
  sellerName: mockSeller.name,
  raisedById: mockBuyer.id,
  raisedByName: mockBuyer.name,
  raisedByRole: 'BUYER',
  reason: 'Missing webhook verification tests',
  description: 'The delivery does not include the signed webhook test coverage listed in scope.',
  status: 'resolved_refund',
  stage: 'RESOLVED',
  claimAmount: 25000,
  refundAmount: 25000,
  releaseAmount: 0,
  resolvedAt: '2026-12-01T10:30:00Z',
  resolvedByAdminName: 'Platform Admin',
  createdAt: '2026-12-01T09:00:00Z',
  updatedAt: '2026-12-01T10:30:00Z',
  messages: [
    {
      id: 1,
      disputeId: 901,
      senderId: mockBuyer.id,
      senderName: mockBuyer.name,
      senderRole: 'BUYER',
      body: 'Sharing screenshots showing webhook tests are missing from the delivered repository.',
      isSystemEvent: false,
      createdAt: '2026-12-01T09:05:00Z',
    },
    {
      id: 2,
      disputeId: 901,
      senderName: 'System',
      senderRole: 'MEDIATOR',
      body: 'Dispute resolved in favor of buyer. Refund initiated.',
      isSystemEvent: true,
      createdAt: '2026-12-01T10:30:00Z',
    },
  ],
  attachments: [],
  settlementOffers: [],
  latestResolution: {
    id: 55,
    disputeId: 901,
    adminName: 'Platform Admin',
    verdict: 'refund_buyer',
    rulingNotes: 'Verified agreed scope item was omitted from delivery v1.',
    buyerRefundAmount: 25000,
    sellerPayoutAmount: 0,
    createdAt: '2026-12-01T10:30:00Z',
  },
};

export const mockCategories = [
  { id: 1, name: 'Web Development', slug: 'web-development', listingCount: 12 },
  { id: 2, name: 'UI/UX Design', slug: 'ui-ux-design', listingCount: 8 },
];

export const mockReviewStatus = {
  orderId: 1003,
  orderNumber: 'MF-2026-1003',
  isCompleted: false,
  canReview: false,
  hasBuyerReviewed: false,
  hasSellerReviewed: false,
  isRevealed: false,
};
