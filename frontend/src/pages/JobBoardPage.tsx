import { QueryErrorState } from '@/components/ui';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { jobsApi, metadataApi } from '@/api';
import { useAuthStore, useUIStore } from '@/store';
import { useDebounce } from '@/hooks/useDebounce';
import { formatPrice, formatDate } from '@/utils';
import type { JobPost, Category } from '@/types';
import {
  Search,
  Briefcase,
  DollarSign,
  Clock,
  Layers,
  ChevronRight,
  ShieldCheck,
  PlusCircle,
  FileText
} from 'lucide-react';

export default function JobBoardPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const { openModal } = useUIStore();

  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebounce(keyword, 300);
  const [selectedCategory, setSelectedCategory] = useState<number | undefined>(undefined);
  const [budgetType, setBudgetType] = useState<string>('ALL');
  const [experienceLevel, setExperienceLevel] = useState<string>('ALL');

  // Categories
  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => metadataApi.getCategories(),
  });
  const categories: Category[] = categoriesData?.data?.data || [];

  // Jobs
  const { data: jobsData, isLoading, isError: isJobsError, refetch: refetchJobs } = useQuery({
    queryKey: ['jobs', debouncedKeyword, selectedCategory, budgetType, experienceLevel],
    queryFn: () =>
      jobsApi.getAll({
        keyword: debouncedKeyword.trim() || undefined,
        categoryId: selectedCategory,
        budgetType: budgetType !== 'ALL' ? budgetType : undefined,
        experienceLevel: experienceLevel !== 'ALL' ? experienceLevel : undefined,
      }),
  });

  const jobs: JobPost[] = jobsData?.data?.data?.content || [];

  const handlePostJobClick = () => {
    if (!isAuthenticated) {
      openModal('auth');
      return;
    }
    navigate('/jobs/new');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* ──── HERO SECTION ──── */}
      <div className="relative rounded-3xl overflow-hidden bg-slate-950 text-white p-8 sm:p-12 shadow-xl border border-slate-800">
        <div className="absolute inset-0 bg-[radial-gradient(#ffffff0d_1px,transparent_1px)] [background-size:20px_20px] pointer-events-none" />

        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center px-3.5 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-semibold text-indigo-200 border border-white/15">
            MarketForge Client Job Board
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight text-white">
            Find High-Paying Freelance Projects & Custom Contracts
          </h1>

          <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
            Browse verified client job postings, submit tailored proposals, and secure guaranteed milestone payments held in MarketForge Escrow.
          </p>

          <div className="pt-2 flex flex-wrap gap-3">
            <button type="button"
              onClick={handlePostJobClick}
              className="px-6 py-3 rounded-xl bg-slate-50 text-slate-950 font-bold text-sm hover:bg-slate-200 transition-all shadow-md cursor-pointer"
            >
              Post a Job as a Client
            </button>
            <Link
              to="/services"
              className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition-all border border-white/20"
            >
              Explore Gigs & Services
            </Link>
          </div>
        </div>
      </div>

      {/* ──── SEARCH & FILTERS BAR ──── */}
      <div className="bg-surface border border-border-subtle rounded-3xl p-5 shadow-sm space-y-4">
        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-fg-muted" size={18} />
          <input
            type="text"
            aria-label="Search open jobs by role, tech stack, or keyword"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Search by role, required tech stack, or keyword (e.g. React, Spring Boot, Figma, Flutter)..."
            className="w-full pl-11 pr-4 py-3 rounded-2xl bg-surface-muted border border-border-subtle text-sm text-fg placeholder:text-fg-muted focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
          />
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            <select
              aria-label="Filter jobs by category"
              value={selectedCategory || ''}
              onChange={(e) => setSelectedCategory(e.target.value ? Number(e.target.value) : undefined)}
              className="px-3 py-2 rounded-xl border border-border-subtle text-xs font-semibold text-fg bg-surface-muted hover:bg-surface dark:hover:bg-slate-700 transition-colors focus:ring-2 focus:ring-primary-500"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Budget Type */}
            <div className="inline-flex rounded-xl bg-surface-muted p-1 text-xs font-semibold">
              {['ALL', 'FIXED_PRICE', 'HOURLY'].map((type) => (
                <button type="button"
                  key={type}
                  aria-pressed={budgetType === type}
                  onClick={() => setBudgetType(type)}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    budgetType === type
                      ? 'bg-surface dark:bg-slate-700 text-fg shadow-sm font-bold'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {type === 'ALL' ? 'All Budgets' : type === 'FIXED_PRICE' ? 'Fixed Price' : 'Hourly'}
                </button>
              ))}
            </div>

            {/* Experience Level */}
            <select
              aria-label="Filter jobs by experience level"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border-subtle text-xs font-semibold text-fg bg-surface-muted hover:bg-surface dark:hover:bg-slate-700 transition-colors focus:ring-2 focus:ring-primary-500"
            >
              <option value="ALL">All Experience Levels</option>
              <option value="ENTRY">Entry Level</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="EXPERT">Expert</option>
            </select>
          </div>

          <div className="text-xs text-fg-muted font-medium">
            Showing <span className="font-bold text-fg">{jobs.length}</span> open jobs
          </div>
        </div>
      </div>

      {/* ──── JOBS LIST ──── */}
      {isLoading ? (
        <div className="space-y-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 bg-surface-muted rounded-3xl" />
          ))}
        </div>
      ) : isJobsError ? (
        <QueryErrorState
          title="Unable to load open jobs"
          description="We could not load the job board right now. Please retry."
          onRetry={() => refetchJobs()}
        />
      ) : jobs.length === 0 ? (
        <div className="card p-16 text-center space-y-4">
          <div className="w-16 h-16 bg-primary-100 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 rounded-2xl mx-auto flex items-center justify-center">
            <Briefcase size={32} />
          </div>
          <h3 className="text-lg font-bold text-fg">No jobs match your search criteria</h3>
          <p className="text-sm text-fg-muted max-w-sm mx-auto">
            Try adjusting your search terms, changing category filters, or be the first client to post a job!
          </p>
          <button type="button"
            onClick={handlePostJobClick}
            className="btn-primary inline-flex items-center gap-2 mt-2"
          >
            <PlusCircle size={16} /> Post a Project Now
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Link
              key={job.id}
              to={`/jobs/${job.slug}`}
              className="block bg-surface border border-border-subtle hover:border-primary-400 dark:hover:border-primary-500/50 hover:shadow-md rounded-3xl p-6 transition-all group relative overflow-hidden"
            >
              <div className="space-y-3">
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-fg-muted uppercase tracking-wider">
                      Posted {formatDate(job.createdAt)}
                    </span>
                    {job.category && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">•</span>
                        <span className="text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 px-2.5 py-0.5 rounded-full">
                          {job.category.name}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Budget pill */}
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-xl w-fit font-bold text-sm border border-emerald-100 dark:border-emerald-800/40">
                    <DollarSign size={15} />
                    <span>
                      {job.budgetType === 'HOURLY'
                        ? `${formatPrice(job.budgetAmount)}/hr`
                        : formatPrice(job.budgetAmount)}
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-normal">
                      ({job.budgetType === 'HOURLY' ? 'Hourly' : 'Fixed Price'})
                    </span>
                  </div>
                </div>

                {/* Job Title */}
                <h3 className="text-lg sm:text-xl font-bold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                  {job.title}
                </h3>

                {/* Description snippet */}
                <p className="text-xs sm:text-sm text-fg-muted line-clamp-2 leading-relaxed">
                  {job.description}
                </p>

                {/* Skills tags */}
                {job.skills && job.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {job.skills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="text-xs bg-surface-muted hover:bg-surface-muted text-fg px-2.5 py-1 rounded-lg font-medium transition-colors"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                {/* Meta details footer */}
                <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-4 text-xs text-fg-muted">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <Clock size={13} className="text-fg-muted" />
                      <span>{job.duration || '1 to 3 months'}</span>
                    </span>

                    <span className="flex items-center gap-1.5">
                      <Layers size={13} className="text-fg-muted" />
                      <span className="capitalize">{job.experienceLevel?.toLowerCase()} Level</span>
                    </span>

                    <span className="flex items-center gap-1.5 text-primary-600 dark:text-primary-400 font-medium">
                      <FileText size={13} />
                      <span>{job.proposalsCount} Proposals</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 text-fg font-medium">
                      <ShieldCheck size={14} className="text-emerald-500" />
                      <span>Verified Client: {job.client?.name}</span>
                    </div>

                    <span className="text-primary-600 dark:text-primary-400 font-bold group-hover:translate-x-0.5 transition-transform flex items-center">
                      View Job <ChevronRight size={14} />
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
