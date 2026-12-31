import { Link } from 'react-router-dom';
import { Compass, ArrowLeft, Search } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4 py-16 bg-bg">
      <div className="max-w-lg w-full bg-surface border border-border-subtle rounded-3xl p-8 sm:p-10 text-center shadow-sm space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center mx-auto">
          <Compass size={32} />
        </div>
        <div className="space-y-2">
          <span className="inline-block text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">
            Error 404
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-fg tracking-tight">
            Page Not Found
          </h1>
          <p className="text-sm text-fg-muted leading-relaxed">
            The page you are looking for may have moved, expired, or never existed. Explore active services or return home.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link to="/" className="btn-primary inline-flex items-center gap-2 text-sm font-bold">
            <ArrowLeft size={16} /> Back to Home
          </Link>
          <Link to="/services" className="btn-secondary inline-flex items-center gap-2 text-sm font-semibold">
            <Search size={16} /> Browse Services
          </Link>
        </div>
      </div>
    </div>
  );
}
