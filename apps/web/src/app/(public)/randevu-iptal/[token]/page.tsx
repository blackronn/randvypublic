import type { Metadata } from 'next';
import { CancelLinkClient } from './CancelLinkClient';

// Token'lı kişisel sayfa: arama motorlarına kapalı, her istekte taze.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Randevu İptali | Randvy',
  robots: { index: false, follow: false, nocache: true },
};

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function CancelAppointmentPage({ params }: PageProps): Promise<React.JSX.Element> {
  const { token } = await params;
  return <CancelLinkClient token={token} />;
}
