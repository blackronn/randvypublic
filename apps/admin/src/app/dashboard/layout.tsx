import { Sidebar } from '@/components/layout/Sidebar';
import { UserProvider } from '@/components/providers/UserContext';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <UserProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        {/* pt-16 → mobile üst bar için boşluk; md:pt-8 → desktop normal padding */}
        <main className="flex-1 overflow-auto p-4 pt-16 md:p-8 md:pt-8">{children}</main>
      </div>
    </UserProvider>
  );
}
