'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, FileText, Loader2, RefreshCw, Search, Users } from 'lucide-react';

import { workforceApi, type WorkforceDomain, type WorkforceReport } from './api';
import { EmptyState, Panel, StatCard, formatDate, inputClass } from './ui';

interface WorkReportsViewProps {
  token: string | null;
  apiUrl: string;
}

const DOMAIN_LABELS: Record<WorkforceDomain, string> = {
  MARKETING: 'Digital Marketing',
  JANITOR: 'Janitorial Services',
  SECURITY: 'Security & Facilities',
  CHEF: 'Chef Operations',
  COUNSELLOR: 'Counselling',
  PSYCHIATRIST: 'Consultant Psychiatrist',
  PSYCHIATRIC_NURSE: 'Psychiatric Nursing',
};

const DOMAINS = Object.keys(DOMAIN_LABELS) as WorkforceDomain[];

const REPORT_TYPES = [
  'Daily Report',
  'Weekly Report',
  'Monthly Report',
  'Shift Report',
  'Handover Report',
  'Incident Report',
  'Progress Report',
  'Other',
];

const domainLabel = (domain?: string | null) =>
  DOMAIN_LABELS[(domain || '') as WorkforceDomain] || String(domain || '—');

/**
 * The Director's review board: every work report submitted by staff, across all
 * workforce domains, with the reporting role that sent it. Reports are written
 * by the staff workspaces and land here in one place.
 */
export default function WorkReportsView({ token, apiUrl }: WorkReportsViewProps) {
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [domain, setDomain] = useState<string>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await workforceApi.reportsAll(apiUrl, token, {
        domain: domain || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      setReports(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err?.message || 'Could not load the work reports.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, domain, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return reports;
    return reports.filter((report) =>
      [report.summary, report.challenges, report.nextSteps, report.reportType, report.submittedBy]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [reports, search]);

  const byDomain = useMemo(() => {
    const counts: Record<string, number> = {};
    reports.forEach((report) => {
      counts[report.domain] = (counts[report.domain] ?? 0) + 1;
    });
    return counts;
  }, [reports]);

  const thisWeek = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
    return reports.filter((report) => new Date(report.createdAt).getTime() >= cutoff).length;
  }, [reports]);

  const exportCsv = () => {
    const header = ['Submitted', 'Domain', 'Type', 'Submitted by', 'Period', 'Summary', 'Challenges', 'Next steps'];
    const escape = (value: any) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filtered.map((report) =>
        [
          report.createdAt,
          domainLabel(report.domain),
          report.reportType,
          report.submittedBy,
          report.periodStart && report.periodEnd ? `${report.periodStart} to ${report.periodEnd}` : '',
          report.summary,
          report.challenges ?? '',
          report.nextSteps ?? '',
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Calyvia-work-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <Panel
        title="Work Reports"
        subtitle="Every work report submitted by staff across the workforce spaces. Counsellors, consultant psychiatrists, psychiatric nurses and the operational teams all report into this register for your review."
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!filtered.length}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        }
      >
        <p className="text-xs text-muted-foreground">
          {filtered.length} of {reports.length} report{reports.length === 1 ? '' : 's'} shown.
        </p>
      </Panel>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Reports received" value={reports.length} />
        <StatCard label="Last 7 days" value={thisWeek} />
        <StatCard
          label="Clinical reports"
          value={
            (byDomain.COUNSELLOR ?? 0) + (byDomain.PSYCHIATRIST ?? 0) + (byDomain.PSYCHIATRIC_NURSE ?? 0)
          }
        />
        <StatCard
          label="Operational reports"
          value={
            (byDomain.MARKETING ?? 0) + (byDomain.JANITOR ?? 0) + (byDomain.SECURITY ?? 0) + (byDomain.CHEF ?? 0)
          }
        />
      </div>

      <Panel title="Filter the register" subtitle="Narrow by workforce space, reporting period or keyword.">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block text-xs">
            <span className="block font-semibold text-foreground mb-1.5">Workforce space</span>
            <select value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
              <option value="">All spaces</option>
              {DOMAINS.map((item) => (
                <option key={item} value={item}>
                  {DOMAIN_LABELS[item]} ({byDomain[item] ?? 0})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span className="block font-semibold text-foreground mb-1.5">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </label>
          <label className="block text-xs">
            <span className="block font-semibold text-foreground mb-1.5">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          </label>
          <label className="block text-xs">
            <span className="block font-semibold text-foreground mb-1.5">Search</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Summary, challenges, next steps…"
                className={`${inputClass} pl-8`}
              />
            </div>
          </label>
        </div>
      </Panel>

      <Panel title="Submitted reports" subtitle="Select a row to read the full report.">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading work reports…
          </div>
        ) : error ? (
          <div className="flex items-start gap-2 text-xs p-3 rounded-xl border bg-destructive-soft text-destructive border-destructive/30">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : !filtered.length ? (
          <EmptyState>
            <FileText className="w-7 h-7 mx-auto text-muted-foreground/40 mb-2" />
            No work reports match this view. Staff submit reports from their workforce workspace.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-2 pr-4 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Submitted
                  </th>
                  <th className="py-2 pr-4 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Space
                  </th>
                  <th className="py-2 pr-4 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Report type
                  </th>
                  <th className="py-2 pr-4 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Submitted by
                  </th>
                  <th className="py-2 pr-4 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Summary
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((report) => (
                  <React.Fragment key={report.id}>
                    <tr
                      onClick={() => setExpanded(expanded === report.id ? null : report.id)}
                      className="border-b border-border/60 cursor-pointer hover:bg-surface-subtle"
                    >
                      <td className="py-3 pr-4 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(report.createdAt)}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-semibold">
                          <Users className="w-3 h-3" />
                          {domainLabel(report.domain)}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold text-foreground">
                        {report.reportType}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {report.submittedByName || report.submittedBy || '—'}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground max-w-md">
                        <span className="line-clamp-2">{report.summary}</span>
                      </td>
                    </tr>
                    {expanded === report.id && (
                      <tr className="border-b border-border/60 bg-surface-subtle">
                        <td colSpan={5} className="py-4 px-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                            <div>
                              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                                Reporting period
                              </p>
                              <p className="text-foreground">
                                {report.periodStart && report.periodEnd
                                  ? `${formatDate(report.periodStart)} — ${formatDate(report.periodEnd)}`
                                  : 'Not specified'}
                              </p>
                              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-3 mb-1">
                                Summary
                              </p>
                              <p className="text-foreground whitespace-pre-wrap">{report.summary}</p>
                            </div>
                            <div className="space-y-3">
                              <div>
                                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                                  Challenges
                                </p>
                                <p className="text-foreground whitespace-pre-wrap">
                                  {report.challenges || '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                                  Next steps
                                </p>
                                <p className="text-foreground whitespace-pre-wrap">
                                  {report.nextSteps || '—'}
                                </p>
                              </div>
                              {report.notes ? (
                                <div>
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                                    Notes
                                  </p>
                                  <p className="text-foreground whitespace-pre-wrap">{report.notes}</p>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
