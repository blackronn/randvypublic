import type { Metadata } from 'next';
import { LEGAL } from '@/lib/legal-info';
import { AboutContent } from './AboutContent';

export const metadata: Metadata = {
  title: `Hakkımızda | ${LEGAL.brandName}`,
  description: `${LEGAL.brandName} hakkında kurumsal bilgiler, güvenli ödeme ve müşteri/işletme deneyimi yaklaşımı.`,
};

export default function AboutPage() {
  return <AboutContent />;
}
