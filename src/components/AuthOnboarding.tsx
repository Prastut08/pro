import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  Upload,
} from 'lucide-react';
import {
  authFetch,
  resendVerificationEmail,
  resetPassword,
  setLocalAuthToken,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { SmartImage } from './ui/SmartImage.tsx';

interface AuthOnboardingProps {
  role: 'customer' | 'freelancer';
}

const DEFAULT_CATEGORIES = [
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

function formatFirebaseError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'auth/popup-closed-by-user') return 'Sign-in popup was closed before finishing.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/user-not-found') return 'No account found with that email address.';
  if (code === 'auth/email-already-in-use') return 'An account already exists for that email.';
  if (code === 'auth/weak-password') return 'Please choose a password with at least 6 characters.';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/password sign-in is not yet enabled in Firebase Auth Console. Please use Google Sign-In below or enable Email/Password in Firebase.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication yet. Open Firebase Console → Authentication → Settings → Authorized domains and add "${host}" (or open the app at http://localhost:3000).`;
  }
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

function splitCsv(val: string): string[] {
  return Array.from(
    new Set(
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({ role }) => {
  const {
    user,
    firebaseUser,
    customerProfile,
    freelancerProfile,
    refreshAccount,
    navigate,
    signOutUser,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  // Onboarding: Customer
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [phone, setPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');

  // Onboarding: Freelancer
  const [photoUrl, setPhotoUrl] = useState('');
  const [professionalTitle, setProfessionalTitle] = useState('');
  const [yearsExperience, setYearsExperience] = useState('3');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [pricingPreference, setPricingPreference] = useState<'fixed' | 'hourly' | 'both'>('both');
  const [hourlyRate, setHourlyRate] = useState('85');
  const [minProjectBudget, setMinProjectBudget] = useState('2500');
  const [availability, setAvailability] = useState<'available' | 'limited' | 'booked'>('available');
  const [skillsText, setSkillsText] = useState('');
  const [languagesText, setLanguagesText] = useState('');
  const [frameworksText, setFrameworksText] = useState('');
  const [designToolsText, setDesignToolsText] = useState('');
  const [preferredCategories, setPreferredCategories] = useState<string[]>(['Business Website']);

  useEffect(() => {
    if (user && user.role === role) {
      if (role === 'customer' && customerProfile?.onboardingCompleted) {
        navigate('/customer');
      } else if (role === 'freelancer' && freelancerProfile?.onboardingCompleted) {
        navigate('/freelancer');
      }
    }
    if (user) {
      setFullName((prev) => prev || user.displayName || '');
      setPhotoUrl((prev) => prev || user.photoUrl || '');
    }
  }, [user, role, customerProfile, freelancerProfile, navigate]);

  const handleAssignRoleAndProceed = async (overrideName?: string) => {
    const res = await authFetch('/api/auth/select-role', {
      method: 'POST',
      body: JSON.stringify({ role, fullName: overrideName || fullName || undefined }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ error: 'Role assignment failed' }));
      throw new Error(errBody.error);
    }
    await refreshAccount();
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const cred = await signInWithGoogle();
      await handleAssignRoleAndProceed(cred.user.displayName ?? undefined);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLocalQuickLogin = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const fallbackEmail =
        email.trim() || (isCustomer ? 'customer@draftline.local' : 'freelancer@draftline.local');
      const fallbackName =
        fullName.trim() || (isCustomer ? 'Customer Owner' : 'Freelancer Developer');
      const res = await fetch('/api/auth/local-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fallbackEmail,
          fullName: fallbackName,
          role,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Local sign-in failed.');
      setLocalAuthToken(json.token);
      await refreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in locally.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'forgot') {
        if (!email.trim()) {
          setError('Please enter your email address.');
          return;
        }
        await resetPassword(email.trim());
        setNotice('Password reset instructions have been sent to your email.');
        setMode('signin');
        return;
      }

      if (mode === 'signup') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          return;
        }
        await signUpWithEmail(email.trim(), password, fullName.trim());
        await handleAssignRoleAndProceed(fullName.trim());
        setNotice('Account created. A verification link has been sent to your inbox.');
      } else {
        await signInWithEmail(email.trim(), password);
        await handleAssignRoleAndProceed();
      }
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      setVerificationSent(true);
      setNotice('Verification email sent again. Refresh after verifying.');
    } catch (err) {
      setError(formatFirebaseError(err));
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Profile photograph must be PNG, JPEG, or WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError('Profile photograph must be smaller than 3 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhotoUrl(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const toggleCategory = (cat: string) => {
    setPreferredCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleCustomerOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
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
      if (!res.ok) throw new Error(json.error ?? 'Could not save customer profile.');
      await refreshAccount();
      navigate('/customer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFreelancerOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/profile/freelancer', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          photoUrl,
          professionalTitle: professionalTitle.trim(),
          bio: bio.trim(),
          yearsExperience: Number(yearsExperience) || 0,
          portfolioUrl: portfolioUrl.trim(),
          githubUrl: githubUrl.trim(),
          pricingPreference,
          hourlyRate: Number(hourlyRate) || 0,
          minProjectBudget: Number(minProjectBudget) || 0,
          location: location.trim(),
          availability,
          preferredCategories,
          skills: splitCsv(skillsText),
          languages: splitCsv(languagesText),
          frameworks: splitCsv(frameworksText),
          designTools: splitCsv(designToolsText),
          onboardingCompleted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not save freelancer profile.');
      await refreshAccount();
      navigate('/freelancer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const isCustomer = role === 'customer';
  const showOnboarding = Boolean(user);

  // If authenticated with conflicting non-admin role, show clean switch message
  if (user && !user.isAdmin && user.role !== 'unassigned' && user.role !== role) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E3E9F2] rounded-xl p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-[#101D35]">
            Separate Account Required
          </h1>
          <p className="mt-3 text-sm text-[#52627A]">
            You are currently signed in as <span className="font-semibold">{user.email}</span> (
            {user.role} account). Please return to your dashboard or sign out to access the {role}{' '}
            portal.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => navigate(user.role === 'freelancer' ? '/freelancer' : '/customer')}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] cursor-pointer"
            >
              Go to My Dashboard
            </button>
            <button
              type="button"
              onClick={signOutUser}
              className="w-full py-2.5 text-sm font-semibold text-[#101D35] border border-[#E3E9F2] rounded-lg hover:bg-[#F5F7FB] cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Visual Brand Column */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#101D35] text-white flex-col justify-between p-12 relative overflow-hidden">
        <div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-sm text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Draftline
          </button>
        </div>

        <div className="my-10">
          <div className="rounded-xl overflow-hidden border border-white/15 mb-8">
            <SmartImage
              src={
                isCustomer
                  ? '/src/assets/images/role_customer_vision_1798476498258.jpg'
                  : '/src/assets/images/role_freelancer_craft_1798476498612.jpg'
              }
              alt={isCustomer ? 'Customer website brief desk' : 'Freelancer developer desk'}
              className="w-full h-56 object-cover"
              fallbackLabel={isCustomer ? 'Customer Portal' : 'Freelancer Portal'}
            />
          </div>
          <p className="text-xs font-semibold tracking-wider text-[#5B8DEF] mb-3">
            {isCustomer ? 'Customer Portal' : 'Freelancer Portal'}
          </p>
          <h2 className="font-display text-3xl font-bold leading-tight text-balance">
            {isCustomer
              ? 'Turn your idea into a clear, developer-ready website brief.'
              : 'Discover projects matched precisely to your skills and stack.'}
          </h2>
          <p className="mt-4 text-sm text-[#94A3B8] leading-relaxed">
            {isCustomer
              ? 'Complete a guided AI discovery interview, download a structured PDF requirement document, and review vetted proposals.'
              : 'Access complete PDF specifications, transparent budgets, and direct project chat rooms without noisy bidding wars.'}
          </p>
        </div>

        <p className="text-xs text-[#64748B]">
          Role-isolated authentication · Private contact controls
        </p>
      </div>

      {/* Right Auth / Onboarding Panel */}
      <div className="lg:col-span-7 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 overflow-y-auto">
        <div className="w-full max-w-xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="lg:hidden inline-flex items-center gap-2 text-sm text-[#78869B] hover:text-[#101D35] mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Draftline
          </button>

          {!showOnboarding ? (
            <div className="bg-white border border-[#E3E9F2] rounded-2xl p-8 sm:p-10">
              <p className="text-xs font-semibold tracking-wider text-[#315EAB]">
                {isCustomer ? 'Customer Authentication' : 'Freelancer Authentication'}
              </p>
              <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#101D35]">
                {mode === 'signin'
                  ? `Sign in as ${isCustomer ? 'Customer' : 'Freelancer'}`
                  : mode === 'signup'
                    ? `Create ${isCustomer ? 'Customer' : 'Freelancer'} Account`
                    : 'Reset your password'}
              </h1>
              <p className="mt-2 text-sm text-[#78869B]">
                {isCustomer
                  ? 'Start and manage your website briefs, PDFs, and developer proposals.'
                  : 'Create your developer profile to browse matched project briefs.'}
              </p>

              {error && (
                <div className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}
              {notice && (
                <div className="mt-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {notice}
                </div>
              )}

              {mode !== 'forgot' && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGoogleAuth}
                    className="mt-6 w-full py-3 px-4 rounded-lg border border-[#E3E9F2] bg-white hover:bg-[#F5F7FB] text-sm font-semibold text-[#101D35] flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.8-.07-1.57-.2-2.31H12v4.37h6.45c-.28 1.5-1.12 2.77-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.68z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0012 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.3a7.2 7.2 0 010-4.6V6.59H1.28a12 12 0 000 10.82l4-3.11z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.18 15.24 0 12 0A12 12 0 001.28 6.59l4 3.11C6.23 6.86 8.88 4.75 12 4.75z"
                      />
                    </svg>
                    Continue with Google
                  </button>

                  <div className="my-6 flex items-center gap-3 text-xs text-[#78869B]">
                    <div className="flex-1 h-px bg-[#E3E9F2]" />
                    <span>or use email</span>
                    <div className="flex-1 h-px bg-[#E3E9F2]" />
                  </div>
                </>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB] bg-white"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB] bg-white"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-[#17243A]">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setError(null);
                          }}
                          className="text-xs font-medium text-[#315EAB] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB] bg-white"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-lg bg-[#101D35] hover:bg-[#1A2D4F] text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                  {!submitting && <ArrowRight className="w-4 h-4" />}
                </button>

                {mode !== 'forgot' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleLocalQuickLogin}
                    className="w-full py-2.5 px-4 rounded-lg border border-[#315EAB]/30 bg-[#EEF3FB] hover:bg-[#315EAB] hover:text-white text-[#315EAB] text-xs font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    Instant Local Sign-In (Works Without Firebase Domain Setup)
                  </button>
                )}
              </form>

              <div className="mt-6 text-center text-xs text-[#78869B]">
                {mode === 'signin' ? (
                  <>
                    New to Draftline?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setError(null);
                      }}
                      className="font-semibold text-[#315EAB] hover:underline cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                      }}
                      className="font-semibold text-[#315EAB] hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>

              <div className="mt-5 pt-5 border-t border-[#E3E9F2] text-center text-xs text-[#78869B]">
                Looking for the other side?{' '}
                <button
                  type="button"
                  onClick={() => navigate(isCustomer ? '/auth/freelancer' : '/auth/customer')}
                  className="font-semibold text-[#101D35] hover:underline cursor-pointer"
                >
                  Switch to {isCustomer ? 'Freelancer' : 'Customer'} Login
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#E3E9F2] rounded-2xl p-8 sm:p-10">
              <div className="flex items-start justify-between gap-4 mb-6">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[#315EAB]">
                    Step 2 of 2 · Profile Setup
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-bold text-[#101D35]">
                    {isCustomer ? 'Complete your customer profile' : 'Build your freelancer profile'}
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="text-xs font-medium text-[#78869B] hover:text-[#101D35] whitespace-nowrap cursor-pointer"
                >
                  Sign out
                </button>
              </div>

              {firebaseUser && !firebaseUser.emailVerified && (
                <div className="mb-6 p-3.5 rounded-lg bg-[#F5F7FB] border border-[#E3E9F2] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-[#17243A]">
                    <Mail className="w-4 h-4 text-[#315EAB]" />
                    <span>Email verification pending for {user?.email}.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={verificationSent}
                    className="font-semibold text-[#315EAB] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {verificationSent ? 'Link sent' : 'Resend link'}
                  </button>
                </div>
              )}

              {(!firebaseUser || firebaseUser.emailVerified) && (
                <div className="mb-6 flex items-center gap-2 text-xs text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {firebaseUser ? 'Verified account' : 'Local session active'}: {user?.email}
                  </span>
                </div>
              )}

              {error && (
                <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}

              {isCustomer ? (
                <form onSubmit={handleCustomerOnboarding} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Full Name *
                      </label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Company / Brand Name
                      </label>
                      <input
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Northstar Studio"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Industry
                      </label>
                      <input
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        placeholder="SaaS, Retail, Healthcare..."
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Location
                      </label>
                      <input
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Singapore, London..."
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Phone (kept private)
                      </label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 555 000 0000"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Existing Website URL
                      </label>
                      <input
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1">
                      About Your Business
                    </label>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Short context on what your business builds..."
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-lg bg-[#315EAB] hover:bg-[#254B8C] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Saving...' : 'Enter Customer Dashboard'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleFreelancerOnboarding} className="space-y-4">
                  <div className="flex items-center gap-4 pb-2">
                    <SmartImage
                      src={photoUrl}
                      alt="Profile avatar preview"
                      className="w-16 h-16 rounded-full object-cover border border-[#E3E9F2] shrink-0"
                      fallbackLabel="You"
                    />
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E3E9F2] text-xs font-semibold text-[#101D35] hover:bg-[#F5F7FB] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Profile Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Full Name *
                      </label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Professional Title *
                      </label>
                      <input
                        required
                        value={professionalTitle}
                        onChange={(e) => setProfessionalTitle(e.target.value)}
                        placeholder="Senior Full-Stack Web Developer"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1">
                      Short Bio
                    </label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Summarize your craft, product sensibility, and delivery style."
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Skills (comma-separated)
                      </label>
                      <input
                        value={skillsText}
                        onChange={(e) => setSkillsText(e.target.value)}
                        placeholder="UI/UX Design, Payments Integration, Technical SEO"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Programming Languages
                      </label>
                      <input
                        value={languagesText}
                        onChange={(e) => setLanguagesText(e.target.value)}
                        placeholder="TypeScript, JavaScript, Python, SQL"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Frameworks
                      </label>
                      <input
                        value={frameworksText}
                        onChange={(e) => setFrameworksText(e.target.value)}
                        placeholder="React, Next.js, Node.js, Tailwind CSS"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Design Tools
                      </label>
                      <input
                        value={designToolsText}
                        onChange={(e) => setDesignToolsText(e.target.value)}
                        placeholder="Figma, Framer, Illustrator"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Years Exp.
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={yearsExperience}
                        onChange={(e) => setYearsExperience(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E3E9F2] rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Hourly ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={hourlyRate}
                        onChange={(e) => setHourlyRate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E3E9F2] rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Min Project ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={minProjectBudget}
                        onChange={(e) => setMinProjectBudget(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E3E9F2] rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Pricing
                      </label>
                      <select
                        value={pricingPreference}
                        onChange={(e) =>
                          setPricingPreference(e.target.value as 'fixed' | 'hourly' | 'both')
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#E3E9F2] rounded-lg bg-white"
                      >
                        <option value="both">Both</option>
                        <option value="fixed">Fixed</option>
                        <option value="hourly">Hourly</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Portfolio URL
                      </label>
                      <input
                        value={portfolioUrl}
                        onChange={(e) => setPortfolioUrl(e.target.value)}
                        placeholder="https://yourportfolio.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        GitHub URL
                      </label>
                      <input
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/username"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Location
                      </label>
                      <input
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Remote, Berlin, Toronto..."
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1">
                        Availability
                      </label>
                      <select
                        value={availability}
                        onChange={(e) =>
                          setAvailability(e.target.value as 'available' | 'limited' | 'booked')
                        }
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E3E9F2] rounded-lg bg-white"
                      >
                        <option value="available">Available now</option>
                        <option value="limited">Limited availability</option>
                        <option value="booked">Currently booked</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-2">
                      Preferred Project Categories
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {DEFAULT_CATEGORIES.map((cat) => {
                        const active = preferredCategories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#101D35] text-white border-[#101D35]'
                                : 'bg-[#F5F7FB] text-[#52627A] border-[#E3E9F2] hover:border-[#315EAB]'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-lg bg-[#101D35] hover:bg-[#1A2D4F] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Saving Profile...' : 'Enter Freelancer Feed'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
