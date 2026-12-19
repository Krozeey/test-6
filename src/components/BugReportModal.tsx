import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bug, CheckCircle2, ChevronRight, Clock, Send, ShieldAlert, Trash2, Wrench, X } from 'lucide-react';
import {
  BUG_REPORT_CATEGORIES,
  BugReportCategory,
  BugReportItem,
  createBugReport,
  deleteBugReport,
  markBugReportViewed,
  subscribeBugReports,
  updateBugReportStatus,
} from '../firebase';

interface BugReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  myUid?: string;
  myUsername?: string;
  isAdmin: boolean;
  initialReports?: BugReportItem[];
}

function formatUkDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(ms);
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function statusMeta(status: BugReportItem['status']) {
  if (status === 'fixed') {
    return {
      label: 'Bug Fixed',
      cls: 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200',
      icon: CheckCircle2,
    };
  }
  if (status === 'in_progress') {
    return {
      label: 'Fix in Progress',
      cls: 'bg-amber-950/80 border-amber-500/60 text-amber-200',
      icon: Wrench,
    };
  }
  return {
    label: 'Waiting to be Seen',
    cls: 'bg-slate-800/80 border-slate-600 text-slate-300',
    icon: Clock,
  };
}

export const BugReportModal: React.FC<BugReportModalProps> = ({
  isOpen,
  onClose,
  myUid,
  myUsername,
  isAdmin,
  initialReports,
}) => {
  const [activeTab, setActiveTab] = useState<'submit' | 'list'>(isAdmin ? 'list' : 'submit');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<BugReportCategory>('Gameplay');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [reports, setReports] = useState<BugReportItem[]>(initialReports ?? []);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(isAdmin ? 'list' : 'submit');
    setSelectedReportId(null);
    setConfirmDeleteId(null);
    setNotice(null);
  }, [isOpen, isAdmin]);

  useEffect(() => {
    if (!isOpen || !myUid) return;
    const unsub = subscribeBugReports(setReports, { uid: myUid, isAdmin });
    return () => unsub();
  }, [isOpen, myUid, isAdmin]);

  if (!isOpen) return null;

  const visibleReports = isAdmin ? reports : reports.filter((r) => r.uid === myUid);
  const unviewedOpenCount = isAdmin
    ? reports.filter((r) => r.status !== 'fixed' && !r.adminViewed).length
    : 0;
  const selectedIndex = selectedReportId
    ? visibleReports.findIndex((r) => r.id === selectedReportId)
    : -1;
  const selectedReport = selectedIndex >= 0 ? visibleReports[selectedIndex] : null;

  const handleOpenReport = async (report: BugReportItem) => {
    setSelectedReportId(report.id);
    setConfirmDeleteId(null);
    setNotice(null);
    if (isAdmin && !report.adminViewed) {
      setReports((prev) =>
        prev.map((r) => (r.id === report.id ? { ...r, adminViewed: true } : r))
      );
      try {
        await markBugReportViewed(report.id);
      } catch (err) {
        console.error('Failed to mark bug report viewed:', err);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim() || busy || !myUid) return;
    setBusy(true);
    setNotice(null);
    try {
      await createBugReport({
        uid: myUid,
        username: myUsername || 'PixelHero',
        title: title.trim(),
        category,
        message: message.trim(),
      });
      setTitle('');
      setCategory('Gameplay');
      setMessage('');
      setNotice({ kind: 'ok', text: 'Bug report sent to admin successfully!' });
      setActiveTab('list');
      setSelectedReportId(null);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to send bug report.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStatus = async (reportId: string, status: BugReportItem['status']) => {
    if (!isAdmin || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await updateBugReportStatus(reportId, status);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status, adminViewed: true } : r))
      );
      setNotice({ kind: 'ok', text: `Marked as "${statusMeta(status).label}".` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to update bug status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (reportId: string) => {
    if (!isAdmin || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteBugReport(reportId);
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      setSelectedReportId(null);
      setConfirmDeleteId(null);
      setNotice({ kind: 'ok', text: 'Bug report deleted.' });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete bug report.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed left-0 top-0 bottom-0 right-[300px] z-50 flex items-center justify-center bg-black/80 p-4"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-2xl max-h-[88vh] bg-[#101420] border border-amber-500/60 shadow-2xl flex flex-col overflow-hidden text-slate-100 select-none">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#151a28] border-b border-amber-500/40">
          <div className="flex items-center gap-2.5">
            <Bug className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-bold tracking-wide text-amber-200 flex items-center gap-2">
                <span>{isAdmin ? 'ADMIN BUG REPORT MANAGER' : 'BUG REPORT CENTER'}</span>
                {isAdmin && unviewedOpenCount > 0 && (
                  <span className="text-red-400 font-mono font-bold">[{unviewedOpenCount}]</span>
                )}
              </h2>
              <p className="text-[10px] font-mono text-slate-400">
                {isAdmin
                  ? 'Click any report to view details, update status, or delete'
                  : 'Report a bug and track only your own submitted reports'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white bg-[#1b2133] border border-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 bg-[#0c0f18] border-b border-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('submit');
              setSelectedReportId(null);
              setConfirmDeleteId(null);
              setNotice(null);
            }}
            className={`py-2.5 flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'submit'
                ? 'border-amber-400 text-amber-300 bg-[#141928]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Submit Bug
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('list');
              setSelectedReportId(null);
              setConfirmDeleteId(null);
              setNotice(null);
            }}
            className={`py-2.5 flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'list'
                ? 'border-amber-400 text-amber-300 bg-[#141928]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>
              {isAdmin ? `All Reports (${visibleReports.length})` : `My Reports (${visibleReports.length})`}
            </span>
            {isAdmin && unviewedOpenCount > 0 && (
              <span className="text-red-400 font-mono font-bold">[{unviewedOpenCount}]</span>
            )}
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 bg-[#0a0d14] flex-1">
          {notice && (
            <div
              className={`p-2.5 border text-xs font-mono ${
                notice.kind === 'ok'
                  ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-200'
                  : 'bg-red-950/80 border-red-500/70 text-red-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {activeTab === 'submit' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-mono font-semibold text-slate-300">Your Username</label>
                  <input
                    type="text"
                    readOnly
                    value={myUsername || 'PixelHero'}
                    className="w-full px-3 py-2 bg-[#141926] border border-slate-700 text-slate-300 text-xs font-mono outline-none cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono font-semibold text-slate-300">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as BugReportCategory)}
                    className="w-full px-3 py-2 bg-[#141926] border border-slate-700 focus:border-amber-400 text-slate-100 text-xs font-mono outline-none cursor-pointer"
                  >
                    {BUG_REPORT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-[#141926] text-slate-100">
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-mono font-semibold text-slate-300">
                  Bug Title <span className="text-slate-500 font-normal">({title.length}/80)</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary of the bug..."
                  className="w-full px-3 py-2 bg-[#141926] border border-slate-700 focus:border-amber-400 text-slate-100 text-xs font-mono outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-mono font-semibold text-slate-300">
                  Description <span className="text-slate-500 font-normal">({message.length}/1000)</span>
                </label>
                <textarea
                  rows={5}
                  required
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe what happened, where it occurred, and steps to reproduce..."
                  className="w-full px-3 py-2 bg-[#141926] border border-slate-700 focus:border-amber-400 text-slate-100 text-xs font-mono outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !title.trim() || !message.trim()}
                className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold font-mono border border-amber-400/60 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Submit Bug Report</span>
              </button>
            </form>
          ) : selectedReport ? (
            /* Individual Clickable Report Detail View */
            (() => {
              const meta = statusMeta(selectedReport.status);
              const StatusIcon = meta.icon;
              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedReportId(null);
                        setConfirmDeleteId(null);
                        setNotice(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-semibold bg-[#151b2b] hover:bg-[#1e263d] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Reports
                    </button>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-bold border ${meta.cls}`}>
                      <StatusIcon className="w-3.5 h-3.5" />
                      {meta.label}
                    </span>
                  </div>

                  <div className="bg-[#121622] border border-slate-800 p-4 space-y-3">
                    <div className="space-y-1.5 border-b border-slate-800 pb-3">
                      <div className="flex items-center flex-wrap gap-2 text-[11px] font-mono">
                        <span className="font-bold text-amber-300">#{selectedIndex + 1}</span>
                        <span className="px-2 py-0.5 bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 text-[10px] font-bold">
                          {selectedReport.category}
                        </span>
                        <span className="text-slate-400">by {selectedReport.username}</span>
                        <span className="text-slate-500 ml-auto">
                          {formatUkDateTime(selectedReport.createdAtMs)} UK
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-white break-words">
                        {selectedReport.title}
                      </h3>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                        Description
                      </div>
                      <p className="text-slate-200 text-xs font-sans leading-relaxed whitespace-pre-wrap break-words bg-[#0c0f18] p-3 border border-slate-800/80 min-h-[100px]">
                        {selectedReport.message}
                      </p>
                    </div>

                    {isAdmin && (
                      <div className="pt-3 border-t border-slate-800 space-y-3">
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            Update Status
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(selectedReport.id, 'waiting')}
                              className={`py-2 px-2 text-xs font-mono font-bold border transition-colors cursor-pointer ${
                                selectedReport.status === 'waiting'
                                  ? 'bg-slate-700 border-slate-400 text-white'
                                  : 'bg-[#0e1320] border-slate-700 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              Waiting to be Seen
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(selectedReport.id, 'in_progress')}
                              className={`py-2 px-2 text-xs font-mono font-bold border transition-colors cursor-pointer ${
                                selectedReport.status === 'in_progress'
                                  ? 'bg-amber-700 border-amber-400 text-white'
                                  : 'bg-[#0e1320] border-slate-700 text-amber-200 hover:bg-amber-950/60'
                              }`}
                            >
                              Fix in Progress
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(selectedReport.id, 'fixed')}
                              className={`py-2 px-2 text-xs font-mono font-bold border transition-colors cursor-pointer ${
                                selectedReport.status === 'fixed'
                                  ? 'bg-emerald-700 border-emerald-400 text-white'
                                  : 'bg-[#0e1320] border-slate-700 text-emerald-200 hover:bg-emerald-950/60'
                              }`}
                            >
                              Mark Fixed
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                          {confirmDeleteId === selectedReport.id ? (
                            <>
                              <span className="text-[11px] font-mono text-red-300 mr-auto">
                                Delete this report permanently?
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-3 py-1.5 text-xs font-mono font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(selectedReport.id)}
                                className="px-3 py-1.5 text-xs font-mono font-bold bg-red-700 hover:bg-red-600 border border-red-400 text-white cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(selectedReport.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold bg-red-950/70 hover:bg-red-900/80 border border-red-500/50 text-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete Report
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            /* Simplified Clickable Report List View */
            <div className="space-y-2">
              {visibleReports.length === 0 ? (
                <div className="text-center py-12 text-slate-500 font-mono text-xs">
                  {isAdmin
                    ? 'No bug reports submitted yet.'
                    : "You haven't submitted any bug reports yet."}
                </div>
              ) : (
                visibleReports.map((report, idx) => {
                  const meta = statusMeta(report.status);
                  const isUnreadForAdmin = isAdmin && report.status !== 'fixed' && !report.adminViewed;
                  return (
                    <button
                      key={report.id}
                      type="button"
                      onClick={() => void handleOpenReport(report)}
                      className={`w-full text-left px-3.5 py-2.5 border transition-colors cursor-pointer flex items-center gap-3 ${
                        isUnreadForAdmin
                          ? 'bg-[#1a131c] border-red-500/50 hover:border-red-400 hover:bg-[#221723]'
                          : 'bg-[#121622] border-slate-800 hover:border-amber-400/50 hover:bg-[#171c2b]'
                      }`}
                    >
                      <span className="text-xs font-mono font-bold text-amber-300 shrink-0 w-8">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          {isUnreadForAdmin && (
                            <span
                              className="w-2 h-2 rounded-full bg-red-500 shrink-0"
                              title="Unviewed open report"
                            />
                          )}
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {report.title}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-2 mt-1 text-[10px] font-mono text-slate-400">
                          <span className="text-indigo-300">{report.category}</span>
                          <span>·</span>
                          <span>by {report.username}</span>
                          <span>·</span>
                          <span>{formatUkDateTime(report.createdAtMs)} UK</span>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border shrink-0 whitespace-nowrap ${meta.cls}`}>
                        {meta.label}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
