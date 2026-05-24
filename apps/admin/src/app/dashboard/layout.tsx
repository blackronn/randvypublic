import { Sidebar } from '@/components/layout/Sidebar';
import { UserProvider } from '@/components/providers/UserContext';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <UserProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        {/* pb-20 → mobile bottom nav için boşluk; md:pb-8 → desktop normal padding */}
        <main className="flex-1 overflow-auto p-4 pb-20 md:p-8 md:pb-8">{children}</main>
      </div>
    </UserProvider>
  );
}
