import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthOnboarding } from './components/AuthOnboarding.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { FreelancerDashboard } from './components/FreelancerDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

const AppRouter: React.FC = () => {
  const { route, loading, user, navigate } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center">
        <p className="font-display text-sm font-semibold text-[#101D35]">Loading BriefReady...</p>
      </div>
    );
  }

  if (route === '/auth/customer') return <AuthOnboarding role="customer" />;
  if (route === '/auth/freelancer') return <AuthOnboarding role="freelancer" />;
  if (route === '/admin') return <AdminDashboard />;

  if (route === '/customer') {
    if (!user) return <AuthOnboarding role="customer" />;
    if (user.role === 'freelancer' && !user.isAdmin) {
      return <FreelancerDashboard />;
    }
    return <CustomerDashboard />;
  }

  if (route === '/freelancer') {
    if (!user) return <AuthOnboarding role="freelancer" />;
    if (user.role === 'customer' && !user.isAdmin) {
      return <CustomerDashboard />;
    }
    return <FreelancerDashboard />;
  }

  if (route === '/messages') {
    if (!user) {
      navigate('/auth/customer');
      return <AuthOnboarding role="customer" />;
    }
    return user.role === 'freelancer' ? <FreelancerDashboard /> : <CustomerDashboard />;
  }

  return <LandingPage />;
};

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
