import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Check,
  Download,
  FileText,
  FolderPlus,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AiConsultantStudio } from './AiConsultantStudio.tsx';
import { MessagingCenter } from './MessagingCenter.tsx';
import { SmartImage } from './ui/SmartImage.tsx';
import type { FreelancerProfile, PortfolioItem, ProjectRecord } from '../types.ts';

type CustomerSection =
  | 'overview'
  | 'projects'
  | 'published'
  | 'consultant'
  | 'applications'
  | 'messages'
  | 'notifications'
  | 'settings';

interface ApplicationRow {
  id: number;
  projectId: number;
  freelancerUserId: number;
  coverLetter: string;
  proposedPrice: number | null;
  estimatedTimeline: string;
  portfolioHighlightUrl: string;
  matchScore: number;
  matchBreakdown: { summary: string; matchedSkills: string[]; matchedTech: string[] } | null;
  status: string;
  contactUnlocked: boolean;
  createdAt: string;
  freelancer: {
    user: { id: number; email: string; displayName: string; photoUrl: string } | null;
    profile: FreelancerProfile | null;
    portfolios: PortfolioItem[];
  };
}

const WEBSITE_TYPES = [
  'Business Website',
  'E-Commerce',
  'Portfolio Website',
  'Educational Platform',
  'Blog & Content',
  'SaaS Platform',
  'Social Networking',
  'Landing Page',
  'Booking Platform',
  'Custom Web Application',
];

export const CustomerDashboard: React.FC = () => {
  const {
    user,
    customerProfile,
    notifications,
    unreadNotifications,
    markAllNotificationsRead,
    refreshAccount,
    signOutUser,
    navigate,
  } = useAuth();

  const [section, setSection] = useState<CustomerSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [selectedAppProjectId, setSelectedAppProjectId] = useState<number | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);

  // Create Project Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState('Business Website');
  const [newCategory, setNewCategory] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Settings form
  const [fullName, setFullName] = useState(customerProfile?.fullName ?? user?.displayName ?? '');
  const [companyName, setCompanyName] = useState(customerProfile?.companyName ?? '');
  const [industry, setIndustry] = useState(customerProfile?.industry ?? '');
  const [phone, setPhone] = useState(customerProfile?.phone ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(customerProfile?.websiteUrl ?? '');
  const [location, setLocation] = useState(customerProfile?.location ?? '');
  const [bio, setBio] = useState(customerProfile?.bio ?? '');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const res = await authFetch('/api/projects');
      if (res.ok) {
        const json = await res.json();
        const list = (json.projects ?? []) as ProjectRecord[];
        setProjects(list);
        if (!selectedAppProjectId && list.length > 0) {
          setSelectedAppProjectId(list[0].id);
        }
      }
    } catch {
      setError('Unable to load projects.');
    } finally {
      setLoadingProjects(false);
    }
  }, [selectedAppProjectId]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (customerProfile) {
      setFullName(customerProfile.fullName);
      setCompanyName(customerProfile.companyName);
      setIndustry(customerProfile.industry);
      setPhone(customerProfile.phone);
      setWebsiteUrl(customerProfile.websiteUrl);
      setLocation(customerProfile.location);
      setBio(customerProfile.bio);
    }
  }, [customerProfile]);

  const loadApplications = useCallback(async (projectId: number) => {
    setLoadingApps(true);
    try {
      const res = await authFetch(`/api/projects/${projectId}/applications`);
      if (res.ok) {
        const json = await res.json();
        setApplications(json.applications ?? []);
      }
    } catch {
      setError('Unable to load applications.');
    } finally {
      setLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'applications' && selectedAppProjectId) {
      loadApplications(selectedAppProjectId);
    }
  }, [section, selectedAppProjectId, loadApplications]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          websiteType: newType,
          businessCategory: newCategory.trim() || 'General',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not create project.');
      setShowCreateModal(false);
      setNewTitle('');
      setNewCategory('');
      await loadProjects();
      setActiveProjectId(json.project.id);
      setSection('consultant');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProject = async (projectId: number) => {
    const res = await authFetch(`/api/projects/${projectId}`, { method: 'DELETE' });
    if (res.ok) {
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProjectId === projectId) setActiveProjectId(null);
    }
  };

  const handleTogglePublishProject = async (project: ProjectRecord) => {
    const nextStatus = project.status === 'published' ? 'draft' : 'published';
    const res = await authFetch(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ status: nextStatus, visibility: 'public' }),
    });
    if (res.ok) {
      await loadProjects();
      setNotice(
        nextStatus === 'published'
          ? `"${project.title}" published! It is now visible in Published and the Freelancer Post Feed.`
          : `"${project.title}" moved back to draft.`,
      );
    }
  };

  const handleDownloadProjectTxt = async (project: ProjectRecord) => {
    try {
      const res = await authFetch(`/api/projects/${project.id}/txt`);
      if (!res.ok) throw new Error('Unable to download TXT file.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const slug =
        (project.title || 'project')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || 'project';
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-requirements.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to download .TXT file.');
    }
  };

  const handleUpdateApplicationStatus = async (
    applicationId: number,
    status: 'shortlisted' | 'accepted' | 'rejected',
  ) => {
    try {
      const res = await authFetch(`/api/applications/${applicationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Unable to update application status.');
      if (selectedAppProjectId) await loadApplications(selectedAppProjectId);
      setNotice(`Application marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleOpenChat = async (projectId: number, freelancerUserId: number) => {
    const res = await authFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ projectId, freelancerUserId }),
    });
    if (res.ok) {
      const json = await res.json();
      setActiveConvId(json.conversation.id);
      setSection('messages');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/profile/customer', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          industry: industry.trim(),
          phone: phone.trim(),
          websiteUrl: websiteUrl.trim(),
          location: location.trim(),
          bio: bio.trim(),
          onboardingCompleted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to save profile.');
      await refreshAccount();
      setNotice('Customer profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const publishedProjects = projects.filter((p) => p.status === 'published');
  const publishedCount = publishedProjects.length;
  const totalApplicants = projects.reduce((sum, p) => sum + (p.applicationCount ?? 0), 0);
  const completedBriefs = projects.filter((p) => p.interviewComplete || p.latestPdf).length;

  const navItems: Array<{ id: CustomerSection; label: string; icon: React.ElementType; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'My Projects', icon: Briefcase },
    { id: 'published', label: 'Published', icon: Globe, badge: publishedCount },
    { id: 'consultant', label: 'AI Consultant', icon: FileText },
    { id: 'applications', label: 'Applications', icon: Users },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { id: 'settings', label: 'Profile & Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#101D35] text-white flex flex-col transition-transform lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-display text-lg font-bold tracking-tight text-white cursor-pointer"
          >
            BriefReady
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-[#94A3B8] hover:text-white cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-[#315EAB] text-white' : 'text-[#CBD5E1] hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono text-xs tabular-nums bg-white/20 px-1.5 py-0.5 rounded">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          {user?.isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#5B8DEF] hover:text-white cursor-pointer"
            >
              Open Admin Console
            </button>
          )}
          <div className="px-3.5 py-2">
            <p className="text-xs font-semibold text-white truncate">
              {customerProfile?.fullName || user?.displayName || 'Customer'}
            </p>
            <p className="text-[11px] text-[#94A3B8] truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={signOutUser}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 glass-bar border-b border-[#E2E8F0] px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-[#101D35] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base font-bold text-[#101D35] truncate">
              Customer Workspace / {navItems.find((i) => i.id === section)?.label}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#315EAB] hover:bg-[#254B8C] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            Create New Project
          </button>
        </header>

        <main className="flex-1 p-6 max-w-[1200px] w-full mx-auto space-y-6">
          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="font-semibold cursor-pointer">
                Dismiss
              </button>
            </div>
          )}
          {notice && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex justify-between">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="font-semibold cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {section === 'overview' && (
            <div className="space-y-6">
              <div className="studio-card p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#EEF3FB]/60">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-[#315EAB]">
                    Welcome back
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[#101D35]">
                    {customerProfile?.fullName || user?.displayName || 'Project Owner'}
                  </h2>
                  <p className="mt-2 text-sm text-[#52627A] max-w-lg">
                    Launch the Webora RAG AI Consultant to answer guided discovery questions and
                    export a complete Project Requirement Document (.TXT and PDF) for freelancers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="px-5 py-3 text-sm font-semibold text-white bg-[#101D35] hover:bg-[#1A2D4F] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start AI Discovery
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Projects', value: projects.length },
                  { label: 'Published Briefs', value: publishedCount },
                  { label: 'Generated PDFs', value: completedBriefs },
                  { label: 'Proposals Received', value: totalApplicants },
                ].map((stat) => (
                  <div key={stat.label} className="studio-card studio-card-hover p-5">
                    <p className="text-xs text-[#78869B]">{stat.label}</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#101D35] tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-[#E3E9F2] rounded-xl">
                <div className="px-6 py-4 border-b border-[#E3E9F2] flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#101D35]">Recent Projects</h3>
                  <button
                    type="button"
                    onClick={() => setSection('projects')}
                    className="text-xs font-semibold text-[#315EAB] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                {loadingProjects ? (
                  <div className="p-6 space-y-3">
                    <div className="h-12 bg-[#F5F7FB] rounded animate-pulse" />
                  </div>
                ) : projects.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-[#101D35]">No projects created yet</p>
                    <p className="mt-1 text-xs text-[#78869B]">
                      Click Create New Project to start your first AI consultant interview.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E3E9F2]">
                    {projects.slice(0, 5).map((p) => (
                      <div
                        key={p.id}
                        className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-display text-sm font-bold text-[#101D35]">{p.title}</p>
                          <p className="text-xs text-[#78869B]">
                            {p.websiteType} · {p.status} · {p.interviewProgress}% discovery ·{' '}
                            {p.applicationCount ?? 0} proposals
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProjectId(p.id);
                            setSection('consultant');
                          }}
                          className="px-3.5 py-2 text-xs font-semibold text-[#315EAB] border border-[#E3E9F2] hover:border-[#315EAB] rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          Open Consultant Studio
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'projects' && (
            <div className="space-y-4">
              {loadingProjects ? (
                <div className="h-40 bg-white border border-[#E3E9F2] rounded-xl animate-pulse" />
              ) : projects.length === 0 ? (
                <div className="bg-white border border-[#E3E9F2] rounded-xl p-12 text-center">
                  <Briefcase className="w-8 h-8 text-[#78869B] mx-auto mb-3" />
                  <h3 className="font-display text-lg font-bold text-[#101D35]">
                    Start your first project brief
                  </h3>
                  <p className="mt-2 text-sm text-[#52627A]">
                    Our AI Project Consultant guides you step-by-step and generates a downloadable PDF.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-[#315EAB] rounded-lg cursor-pointer"
                  >
                    Create New Project
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {projects.map((p) => (
                    <article
                      key={p.id}
                      className="studio-card studio-card-hover p-6 flex flex-col justify-between gap-5"
                    >
                      <div>
                        <p className="text-xs text-[#78869B]">
                          {p.businessCategory} · {p.websiteType} · {p.status}
                        </p>
                        <h3 className="mt-1.5 font-display text-lg font-bold text-[#101D35]">
                          {p.title}
                        </h3>
                        <p className="mt-2 text-sm text-[#52627A] line-clamp-2">
                          {p.summary || 'Complete the AI interview to build your structured overview.'}
                        </p>
                        <div className="mt-4 flex items-center gap-4 text-xs text-[#78869B] tabular-nums">
                          <span>Budget: {p.budgetLabel}</span>
                          <span>Timeline: {p.deliveryTimeline}</span>
                          <span>{p.applicationCount ?? 0} proposals</span>
                        </div>
                      </div>
                      <div className="pt-4 border-t border-[#E3E9F2] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveProjectId(p.id);
                              setSection('consultant');
                            }}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] cursor-pointer"
                          >
                            AI Consultant & .TXT / PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAppProjectId(p.id);
                              setSection('applications');
                            }}
                            className="px-3.5 py-2 text-xs font-semibold text-[#101D35] border border-[#E3E9F2] rounded-lg hover:bg-[#F5F7FB] cursor-pointer"
                          >
                            Applications
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteProject(p.id)}
                          className="p-2 text-[#78869B] hover:text-red-600 cursor-pointer"
                          aria-label={`Delete ${p.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'published' && (
            <div className="space-y-4">
              {publishedProjects.length === 0 ? (
                <div className="studio-card p-12 text-center space-y-3">
                  <Globe className="w-8 h-8 text-[#315EAB] mx-auto" />
                  <h3 className="font-display text-lg font-bold text-[#101D35]">
                    No published projects yet
                  </h3>
                  <p className="text-sm text-[#52627A] max-w-md mx-auto">
                    Complete your AI Consultant interview and click Publish Project to showcase your website brief and .TXT file in the Freelancer Post Feed.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('projects')}
                    className="mt-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#315EAB] rounded-lg cursor-pointer"
                  >
                    Go to My Projects
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {publishedProjects.map((p) => (
                    <article
                      key={p.id}
                      className="studio-card studio-card-hover p-6 flex flex-col justify-between gap-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Live in Freelancer Feed
                          </span>
                          <span className="text-xs text-[#78869B]">{p.websiteType}</span>
                        </div>
                        <h3 className="mt-1.5 font-display text-lg font-bold text-[#101D35]">
                          {p.title}
                        </h3>
                        <p className="mt-2 text-sm text-[#52627A] line-clamp-2">
                          {p.summary || 'Published website requirement document with .TXT file and customer details.'}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#78869B] tabular-nums">
                          <span>Budget: {p.budgetLabel}</span>
                          <span>Timeline: {p.deliveryTimeline}</span>
                          <span>{p.applicationCount ?? 0} proposals</span>
                        </div>
                      </div>
                      <div className="pt-4 border-t border-[#E3E9F2] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadProjectTxt(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#315EAB] bg-[#EEF3FB] border border-[#315EAB]/20 hover:bg-[#315EAB] hover:text-white rounded-lg cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            .TXT File
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveProjectId(p.id);
                              setSection('consultant');
                            }}
                            className="px-3 py-2 text-xs font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] cursor-pointer"
                          >
                            Open Studio
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAppProjectId(p.id);
                              setSection('applications');
                            }}
                            className="px-3 py-2 text-xs font-semibold text-[#101D35] border border-[#E3E9F2] rounded-lg hover:bg-[#F5F7FB] cursor-pointer"
                          >
                            Applications
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTogglePublishProject(p)}
                          className="text-xs font-semibold text-[#64748B] hover:text-red-600 cursor-pointer"
                        >
                          Unpublish
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'consultant' && (
            <>
              {activeProjectId ? (
                <AiConsultantStudio
                  projectId={activeProjectId}
                  onBack={() => setSection('projects')}
                  onProjectUpdated={loadProjects}
                  onPublished={async () => {
                    await loadProjects();
                    setSection('published');
                  }}
                />
              ) : (
                <div className="bg-white border border-[#E3E9F2] rounded-xl p-10 text-center space-y-4">
                  <FileText className="w-8 h-8 text-[#315EAB] mx-auto" />
                  <h2 className="font-display text-xl font-bold text-[#101D35]">
                    Choose a project to open the AI Consultant
                  </h2>
                  {projects.length > 0 ? (
                    <div className="max-w-md mx-auto space-y-2">
                      {projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setActiveProjectId(p.id)}
                          className="w-full px-4 py-3 text-left text-sm font-semibold text-[#101D35] border border-[#E3E9F2] hover:border-[#315EAB] rounded-lg flex items-center justify-between cursor-pointer"
                        >
                          <span>{p.title}</span>
                          <span className="font-mono text-xs text-[#78869B] tabular-nums">
                            {p.interviewProgress}%
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-[#315EAB] rounded-lg cursor-pointer"
                    >
                      Create New Project
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {section === 'applications' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E3E9F2] rounded-xl p-4 flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-[#78869B]">Project:</label>
                <select
                  value={selectedAppProjectId ?? ''}
                  onChange={(e) => setSelectedAppProjectId(Number(e.target.value))}
                  className="px-3 py-2 text-sm border border-[#E3E9F2] rounded-lg bg-white"
                >
                  {projects.length === 0 && <option value="">No projects yet</option>}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.applicationCount ?? 0} proposals)
                    </option>
                  ))}
                </select>
              </div>

              {loadingApps ? (
                <div className="h-44 bg-white border border-[#E3E9F2] rounded-xl animate-pulse" />
              ) : applications.length === 0 ? (
                <div className="bg-white border border-[#E3E9F2] rounded-xl p-12 text-center">
                  <Users className="w-8 h-8 text-[#78869B] mx-auto mb-3" />
                  <p className="font-display text-base font-bold text-[#101D35]">
                    No freelancer applications yet
                  </p>
                  <p className="mt-1 text-xs text-[#78869B]">
                    Publish your completed project PDF so eligible developers can submit proposals.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {applications.map((app) => {
                    const fp = app.freelancer.profile;
                    return (
                      <article
                        key={app.id}
                        className="bg-white border border-[#E3E9F2] rounded-xl p-6 space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-4">
                            <SmartImage
                              src={fp?.photoUrl || app.freelancer.user?.photoUrl || ''}
                              alt={fp?.fullName || 'Freelancer avatar'}
                              className="w-12 h-12 rounded-full object-cover border border-[#E3E9F2] shrink-0"
                              fallbackLabel="DEV"
                            />
                            <div>
                              <h3 className="font-display text-base font-bold text-[#101D35]">
                                {fp?.fullName || app.freelancer.user?.displayName || 'Freelancer'}
                              </h3>
                              <p className="text-xs text-[#78869B]">
                                {fp?.professionalTitle || 'Web Developer'} · {fp?.yearsExperience ?? 0} yrs exp ·{' '}
                                {fp?.location || 'Remote'}
                              </p>
                              <p className="mt-1 text-xs text-[#315EAB] font-medium tabular-nums">
                                {app.matchScore}% match · {app.status}
                                {app.proposedPrice ? ` · $${app.proposedPrice.toLocaleString()}` : ''}
                                {app.estimatedTimeline ? ` · ${app.estimatedTimeline}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenChat(app.projectId, app.freelancerUserId)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#101D35] border border-[#E3E9F2] rounded-lg hover:bg-[#F5F7FB] cursor-pointer"
                            >
                              Message
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicationStatus(app.id, 'shortlisted')}
                              className="px-3 py-1.5 text-xs font-semibold text-[#315EAB] border border-[#315EAB]/30 bg-[#EEF3FB] rounded-lg hover:bg-[#315EAB] hover:text-white cursor-pointer"
                            >
                              Shortlist
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicationStatus(app.id, 'accepted')}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicationStatus(app.id, 'rejected')}
                              className="px-3 py-1.5 text-xs font-medium text-[#78869B] border border-[#E3E9F2] rounded-lg hover:text-red-600 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>

                        {app.coverLetter && (
                          <p className="text-sm text-[#17243A] leading-relaxed whitespace-pre-wrap border-t border-[#E3E9F2] pt-4">
                            {app.coverLetter}
                          </p>
                        )}

                        {app.freelancer.portfolios.length > 0 && (
                          <div className="pt-2">
                            <p className="text-xs font-semibold text-[#78869B] mb-2">
                              Portfolio Highlights
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {app.freelancer.portfolios.slice(0, 3).map((item) => (
                                <div
                                  key={item.id}
                                  className="border border-[#E3E9F2] rounded-lg overflow-hidden bg-[#F5F7FB]"
                                >
                                  {item.imageData && (
                                    <SmartImage
                                      src={item.imageData}
                                      alt={item.title}
                                      className="w-full h-28 object-cover"
                                      fallbackLabel={item.title}
                                    />
                                  )}
                                  <div className="p-2.5">
                                    <p className="text-xs font-semibold text-[#101D35] truncate">
                                      {item.title}
                                    </p>
                                    <p className="text-[11px] text-[#78869B] truncate">
                                      {item.category}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === 'messages' && <MessagingCenter initialConversationId={activeConvId} />}

          {section === 'notifications' && (
            <div className="bg-white border border-[#E3E9F2] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E3E9F2] flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#101D35]">Notifications</h2>
                {unreadNotifications > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#315EAB] hover:underline cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#78869B]">
                  No notifications yet.
                </div>
              ) : (
                <div className="divide-y divide-[#E3E9F2]">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-6 py-4 ${n.isRead ? 'bg-white' : 'bg-[#EEF3FB]/50'}`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <p className="text-sm font-semibold text-[#101D35]">{n.title}</p>
                        <span className="text-[11px] text-[#78869B] tabular-nums">
                          {new Date(n.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#52627A]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-[#E3E9F2] rounded-xl p-8 max-w-2xl space-y-5"
            >
              <h2 className="font-display text-lg font-bold text-[#101D35]">Profile & Settings</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">Company</label>
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">Industry</label>
                  <input
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">Location</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">
                    Phone (private until shortlisted)
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1">Website</label>
                  <input
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1">About</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] cursor-pointer disabled:opacity-60"
              >
                {savingSettings ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Create New Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProject}
            className="bg-white border border-[#E3E9F2] rounded-2xl w-full max-w-md p-7 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#101D35]">Create New Project</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-[#78869B] hover:text-[#101D35] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                Project or Business Name *
              </label>
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Harborlight Booking Platform"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                Initial Website Type
              </label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg bg-white"
              >
                {WEBSITE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                Industry / Business Category
              </label>
              <input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g., Hospitality, SaaS, Architecture"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2.5 text-sm font-medium text-[#52627A] hover:text-[#101D35] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#315EAB] hover:bg-[#254B8C] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {creating ? 'Starting...' : 'Launch AI Consultant'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
