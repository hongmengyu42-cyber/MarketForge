import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');

/**
 * Every launch-core file migrated to semantic tokens in Phase 4.
 * Raw solid `bg-white`, `bg-gray-*`, and `text-gray-*` classes fail CI.
 * Translucent glass overlays on dark banners (bg-white/5..30) are allowed.
 */
const MIGRATED_TOKEN_FILES: string[] = [
  'index.css',
  'components/AvatarCropper.tsx',
  'components/ErrorBoundary.tsx',
  'components/common/ThemeToggle.tsx',
  'components/ui/QueryErrorState.tsx',
  'components/modals/AuthModal.tsx',
  'components/modals/EscrowDemoModal.tsx',
  'components/modals/ProfilePictureViewerModal.tsx',
  'components/modals/StripeEscrowCheckoutModal.tsx',
  'layouts/MainLayout.tsx',
  'pages/AboutPage.tsx',
  'pages/AdminDashboardPage.tsx',
  'pages/admin/AdminDisputesTab.tsx',
  'pages/admin/AdminDisputeResolveModal.tsx',
  'pages/admin/AdminEmailsTab.tsx',
  'pages/admin/AdminListingsTab.tsx',
  'pages/admin/AdminOrderActionModal.tsx',
  'pages/admin/AdminOrdersTab.tsx',
  'pages/admin/AdminOverviewTab.tsx',
  'pages/admin/AdminPayoutsTab.tsx',
  'pages/admin/AdminUsersTab.tsx',
  'pages/admin/useAdminDashboard.ts',
  'pages/ContactPage.tsx',
  'pages/DisputeResolutionPage.tsx',
  'pages/ForgotPasswordPage.tsx',
  'pages/HomePage.tsx',
  'pages/JobBoardPage.tsx',
  'pages/JobDetailPage.tsx',
  'pages/ListingDetailPage.tsx',
  'pages/MessagesPage.tsx',
  'pages/NotFoundPage.tsx',
  'pages/messages/ConversationList.tsx',
  'pages/messages/CustomOfferModal.tsx',
  'pages/messages/useMessages.ts',
  'pages/OrderWorkspacePage.tsx',
  'pages/order-workspace/OrderActivityTab.tsx',
  'pages/order-workspace/OrderDeliveriesTab.tsx',
  'pages/order-workspace/OrderMilestonesTab.tsx',
  'pages/order-workspace/OrderModals.tsx',
  'pages/order-workspace/OrderRequirementsTab.tsx',
  'pages/order-workspace/OrderReviewsSection.tsx',
  'pages/order-workspace/useOrderWorkspace.ts',
  'pages/OrdersPage.tsx',
  'pages/PostJobPage.tsx',
  'pages/ProfilePage.tsx',
  'pages/profile/ProfileBadgesTab.tsx',
  'pages/profile/ProfileEditTab.tsx',
  'pages/profile/ProfileModals.tsx',
  'pages/profile/ProfileOverviewTab.tsx',
  'pages/profile/ProfilePortfolioTab.tsx',
  'pages/profile/ProfileSecurityTab.tsx',
  'pages/profile/profilePresets.ts',
  'pages/profile/useProfile.ts',
  'pages/PublicSellerProfilePage.tsx',
  'pages/ResetPasswordPage.tsx',
  'pages/SavedServicesPage.tsx',
  'pages/SellerStudioPage.tsx',
  'pages/ServicesPage.tsx',
  'pages/VerifyEmailPage.tsx',
  'pages/WalletPage.tsx',
  'pages/wallet/WalletModals.tsx',
  'pages/wallet/useWallet.ts',
  'pages/wallet/walletFormatters.ts',
];

const INVALID_TAILWIND_V3_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'shadow-xs', regex: /(?<![a-zA-Z0-9_-])shadow-xs(?![a-zA-Z0-9_-])/g },
  { name: 'shadow-2xs', regex: /(?<![a-zA-Z0-9_-])shadow-2xs(?![a-zA-Z0-9_-])/g },
  { name: 'scale-102', regex: /(?<![a-zA-Z0-9_-])scale-102(?![a-zA-Z0-9_-])/g },
  { name: 'border-3', regex: /(?<![a-zA-Z0-9_-])border-3(?![a-zA-Z0-9_-])/g },
  { name: 'backdrop-blur-xs', regex: /(?<![a-zA-Z0-9_-])backdrop-blur-xs(?![a-zA-Z0-9_-])/g },
  { name: 'bg-linear-to-r', regex: /(?<![a-zA-Z0-9_-])bg-linear-to-r(?![a-zA-Z0-9_-])/g },
  { name: 'bg-linear-to-br', regex: /(?<![a-zA-Z0-9_-])bg-linear-to-br(?![a-zA-Z0-9_-])/g },
  { name: 'outline-hidden', regex: /(?<![a-zA-Z0-9_-])outline-hidden(?![a-zA-Z0-9_-])/g },
];

const RAW_COLOR_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'bg-white (solid/opaque)', regex: /(?<![a-zA-Z0-9_-])bg-white(?!\/(?:5|10|15|20|25|30)\b)(?![a-zA-Z0-9_-])/g },
  { name: 'bg-gray-*', regex: /(?<![a-zA-Z0-9_-])bg-gray-\d+(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
  { name: 'from-gray-*', regex: /(?<![a-zA-Z0-9_-])from-gray-\d+(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
  { name: 'text-gray-*', regex: /(?<![a-zA-Z0-9_-])text-gray-\d+(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
];

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'test' || entry.name === 'node_modules') continue;
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Design tokens & Tailwind v3 guard', () => {
  it('contains no invalid Tailwind v3 / v4-only utility classes across frontend/src', () => {
    const files = walkSourceFiles(SRC_DIR);
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(SRC_DIR, file);
      for (const { name, regex } of INVALID_TAILWIND_V3_PATTERNS) {
        regex.lastIndex = 0;
        if (regex.test(content)) {
          violations.push(`${rel}: contains invalid class "${name}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('contains no raw bg-white / bg-gray-* / text-gray-* classes in migrated token files', () => {
    const violations: string[] = [];

    for (const rel of MIGRATED_TOKEN_FILES) {
      const full = path.join(SRC_DIR, rel);
      const content = fs.readFileSync(full, 'utf8');
      for (const { name, regex } of RAW_COLOR_PATTERNS) {
        regex.lastIndex = 0;
        if (regex.test(content)) {
          violations.push(`${rel}: contains raw "${name}" (use semantic tokens instead)`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('contains no light-only pastel gradients or bg-surface dark-on-dark traps in migrated token files', () => {
    const violations: string[] = [];
    const lightGradientRe = /\bfrom-(?:amber|orange|emerald|green|blue|indigo|purple|red|rose|primary|yellow|slate)-(?:50|100)(?:\/\d+)?\b/;

    for (const rel of MIGRATED_TOKEN_FILES) {
      const full = path.join(SRC_DIR, rel);
      const lines = fs.readFileSync(full, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (lightGradientRe.test(line) && !/\bdark:from-/.test(line)) {
          violations.push(`${rel}:${idx + 1}: light gradient stop missing dark:from-* counterpart`);
        }
        if (/\bbg-surface\b/.test(line) && /\btext-slate-(?:800|900|950)\b/.test(line) && !/\bdark:text-/.test(line)) {
          violations.push(`${rel}:${idx + 1}: bg-surface paired with dark text-slate-* without dark:text-* (invisible in dark mode)`);
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
