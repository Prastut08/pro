import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Settings,
  Tags,
  Trash2,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import type { TaxonomyItem } from '../types.ts';

type AdminTab = 'overview' | 'users' | 'projects' | 'reports' | 'taxonomy' | 'settings';

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    customers: number;
    freelancers: number;
    totalProjects: number;
    publishedProjects: number;
    totalApplications: number;
    openReports: number;
  };
  users: Array<{
    id: number;
    email: string;
    displayName: string;
    role: string;
    status: string;
    createdAt: string;
  }>;
  projects: Array<{
    id: number;
    title: string;
    websiteType: string;
    status: string;
    visibility: string;
    budgetLabel: string;
    createdAt: string;
  }>;
  applications: Array<{ id: number; projectId: number; status: string; matchScore: number }>;
  reports: Array<{
    id: number;
    targetType: string;
    targetId: number;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  categories: TaxonomyItem[];
  settings: Array<{ key: string; value: Record<string, unknown> }>;
}

export const AdminDashboard: React.FC = () => {
  const { user, navigate, signOutUser } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newTaxKind, setNewTaxKind] = useState<'category' | 'skill'>('category');
  const [newTaxName, setNewTaxName] = useState('');
  const [platformName, setPlatformName] = useState('BriefReady');
  const [allowPublicPreview, setAllowPublicPreview] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Admin access denied.');
      setData(json);
      const general = (json.settings ?? []).find(
        (s: { key: string; value: Record<string, unknown> }) => s.key === 'general',
      );
      if (general) {
        if (typeof general.value['platformName'] === 'string') {
          setPlatformName(general.value['platformName']);
        }
        if (typeof general.value['allowPublicPreview'] === 'boolean') {
          setAllowPublicPreview(general.value['allowPublicPreview']);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.isAdmin) loadOverview();
    else setLoading(false);
  }, [user, loadOverview]);

  const updateUserStatus = async (userId: number, status: 'active' | 'suspended') => {
    const res = await authFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadOverview();
  };

  const updateProjectVisibility = async (
    projectId: number,
    status: string,
    visibility: string,
  ) => {
    const res = await authFetch(`/api/admin/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, visibility }),
    });
    if (res.ok) loadOverview();
  };

  const updateReportStatus = async (reportId: number, status: string) => {
    const res = await authFetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadOverview();
  };

  const addTaxonomy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaxName.trim()) return;
    const res = await authFetch('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ kind: newTaxKind, name: newTaxName.trim() }),
    });
    if (res.ok) {
      setNewTaxName('');
      loadOverview();
    }
  };

  const removeTaxonomy = async (id: number) => {
    const res = await authFetch(`/api/admin/categories/${id}`, { method: 'DELETE' });
    if (res.ok) loadOverview();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        key: 'general',
        value: { platformName, allowPublicPreview },
      }),
    });
    if (res.ok) {
      setSavedNotice('Platform settings saved.');
      setTimeout(() => setSavedNotice(null), 3000);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E3E9F2] rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-[#101D35]">Admin Sign-In Required</h1>
          <p className="text-sm text-[#52627A]">
            Please sign in with an administrator account to access the control console.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth/customer')}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg cursor-pointer"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  if (!user.isAdmin) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E3E9F2] rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-[#101D35]">Access Restricted</h1>
          <p className="text-sm text-[#52627A]">
            Your account ({user.email}) does not have administrator privileges.
          </p>
          <button
            type="button"
            onClick={() => navigate(user.role === 'freelancer' ? '/freelancer' : '/customer')}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ElementType }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'reports', label: 'Reports', icon: Flag },
    { id: 'taxonomy', label: 'Categories & Skills', icon: Tags },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="h-16 bg-[#101D35] text-white px-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-sm text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            BriefReady
          </button>
          <span className="text-white/30">/</span>
          <span className="font-display text-sm font-bold">Admin Console</span>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => navigate('/customer')}
            className="text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            Customer View
          </button>
          <button
            type="button"
            onClick={() => navigate('/freelancer')}
            className="text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            Freelancer View
          </button>
          <button
            type="button"
            onClick={signOutUser}
            className="text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E3E9F2] rounded-lg w-fit">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#101D35] text-white'
                    : 'text-[#52627A] hover:text-[#101D35]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {savedNotice}
          </div>
        )}

        {loading || !data ? (
          <div className="h-56 bg-white border border-[#E3E9F2] rounded-xl animate-pulse" />
        ) : (
          <>
            {tab === 'overview' && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Total Users', value: data.stats.totalUsers },
                  { label: 'Customers', value: data.stats.customers },
                  { label: 'Freelancers', value: data.stats.freelancers },
                  { label: 'Published Projects', value: data.stats.publishedProjects },
                  { label: 'Total Projects', value: data.stats.totalProjects },
                  { label: 'Applications', value: data.stats.totalApplications },
                  { label: 'Open Reports', value: data.stats.openReports },
                  { label: 'Taxonomy Terms', value: data.categories.length },
                ].map((s) => (
                  <div key={s.label} className="bg-white border border-[#E3E9F2] rounded-xl p-5">
                    <p className="text-xs text-[#78869B]">{s.label}</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#101D35] tabular-nums">
                      {s.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'users' && (
              <div className="bg-white border border-[#E3E9F2] rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F5F7FB] text-xs text-[#78869B] border-b border-[#E3E9F2]">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Account</th>
                      <th className="px-6 py-3 font-semibold">Role</th>
                      <th className="px-6 py-3 font-semibold">Status</th>
                      <th className="px-6 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E9F2]">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-[#101D35]">{u.displayName || 'User'}</p>
                          <p className="text-xs text-[#78869B]">{u.email}</p>
                        </td>
                        <td className="px-6 py-3.5 text-xs capitalize">{u.role}</td>
                        <td className="px-6 py-3.5 text-xs capitalize">{u.status}</td>
                        <td className="px-6 py-3.5 text-right">
                          {u.id !== user.id && (
                            <button
                              type="button"
                              onClick={() =>
                                updateUserStatus(u.id, u.status === 'active' ? 'suspended' : 'active')
                              }
                              className="px-3 py-1.5 text-xs font-semibold border border-[#E3E9F2] rounded-md hover:border-[#315EAB] cursor-pointer"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Restore'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'projects' && (
              <div className="bg-white border border-[#E3E9F2] rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F5F7FB] text-xs text-[#78869B] border-b border-[#E3E9F2]">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Project</th>
                      <th className="px-6 py-3 font-semibold">Status</th>
                      <th className="px-6 py-3 font-semibold">Visibility</th>
                      <th className="px-6 py-3 font-semibold text-right">Budget</th>
                      <th className="px-6 py-3 font-semibold text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E9F2]">
                    {data.projects.map((p) => (
                      <tr key={p.id}>
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-[#101D35]">{p.title}</p>
                          <p className="text-xs text-[#78869B]">{p.websiteType}</p>
                        </td>
                        <td className="px-6 py-3.5 text-xs capitalize">{p.status}</td>
                        <td className="px-6 py-3.5 text-xs capitalize">{p.visibility}</td>
                        <td className="px-6 py-3.5 text-right font-mono text-xs tabular-nums">
                          {p.budgetLabel}
                        </td>
                        <td className="px-6 py-3.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => updateProjectVisibility(p.id, 'published', 'public')}
                            className="px-2.5 py-1 text-xs border border-[#E3E9F2] rounded cursor-pointer"
                          >
                            Publish
                          </button>
                          <button
                            type="button"
                            onClick={() => updateProjectVisibility(p.id, 'hidden', 'private')}
                            className="px-2.5 py-1 text-xs border border-[#E3E9F2] rounded text-red-600 cursor-pointer"
                          >
                            Hide
                          </button>
                        </td>
                      </tr>
                    ))}
                    {data.projects.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-xs text-[#78869B]">
                          No projects created yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'reports' && (
              <div className="bg-white border border-[#E3E9F2] rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F5F7FB] text-xs text-[#78869B] border-b border-[#E3E9F2]">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Target</th>
                      <th className="px-6 py-3 font-semibold">Reason</th>
                      <th className="px-6 py-3 font-semibold">Status</th>
                      <th className="px-6 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E9F2]">
                    {data.reports.map((r) => (
                      <tr key={r.id}>
                        <td className="px-6 py-3.5 text-xs font-mono">
                          {r.targetType} #{r.targetId}
                        </td>
                        <td className="px-6 py-3.5 text-xs text-[#17243A]">{r.reason}</td>
                        <td className="px-6 py-3.5 text-xs capitalize">{r.status}</td>
                        <td className="px-6 py-3.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => updateReportStatus(r.id, 'resolved')}
                            className="px-2.5 py-1 text-xs border border-[#E3E9F2] rounded cursor-pointer"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => updateReportStatus(r.id, 'dismissed')}
                            className="px-2.5 py-1 text-xs border border-[#E3E9F2] rounded text-[#78869B] cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </td>
                      </tr>
                    ))}
                    {data.reports.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-8 text-center text-xs text-[#78869B]">
                          No reports submitted.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'taxonomy' && (
              <div className="space-y-5">
                <form
                  onSubmit={addTaxonomy}
                  className="bg-white border border-[#E3E9F2] rounded-xl p-5 flex flex-wrap gap-3"
                >
                  <select
                    value={newTaxKind}
                    onChange={(e) => setNewTaxKind(e.target.value as 'category' | 'skill')}
                    className="px-3 py-2 text-sm border border-[#E3E9F2] rounded-lg bg-white"
                  >
                    <option value="category">Category</option>
                    <option value="skill">Skill / Tech</option>
                  </select>
                  <input
                    value={newTaxName}
                    onChange={(e) => setNewTaxName(e.target.value)}
                    placeholder="Add new taxonomy term..."
                    className="flex-1 min-w-[200px] px-3.5 py-2 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#101D35] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {(['category', 'skill'] as const).map((kind) => (
                    <div key={kind} className="bg-white border border-[#E3E9F2] rounded-xl p-5">
                      <h3 className="font-display text-sm font-bold text-[#101D35] mb-3 capitalize">
                        {kind === 'category' ? 'Project Categories' : 'Skills & Technologies'}
                      </h3>
                      <div className="divide-y divide-[#E3E9F2]">
                        {data.categories
                          .filter((c) => c.kind === kind)
                          .map((item) => (
                            <div
                              key={item.id}
                              className="py-2 flex items-center justify-between text-xs"
                            >
                              <span>{item.name}</span>
                              <button
                                type="button"
                                onClick={() => removeTaxonomy(item.id)}
                                className="text-[#78869B] hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'settings' && (
              <form
                onSubmit={saveSettings}
                className="bg-white border border-[#E3E9F2] rounded-xl p-6 max-w-lg space-y-4"
              >
                <h2 className="font-display text-base font-bold text-[#101D35]">
                  Platform Settings
                </h2>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">
                    Platform Name
                  </label>
                  <input
                    value={platformName}
                    onChange={(e) => setPlatformName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-xs text-[#17243A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowPublicPreview}
                    onChange={(e) => setAllowPublicPreview(e.target.checked)}
                  />
                  Show published projects on the public landing page
                </label>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg cursor-pointer"
                >
                  Save Settings
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};
