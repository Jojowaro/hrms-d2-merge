import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Manajemen Lowongan Kerja - Squad D2 | Andima HRMS',
  description: 'Pengaturan buka dan tutup lowongan kerja untuk portal publik PT Andima Transportindo.',
};

export default function JobOpeningsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
