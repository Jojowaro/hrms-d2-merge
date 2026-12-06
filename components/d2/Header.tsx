'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import AppNavbar from '@/components/AppNavbar';
import { useLanguage } from '@/lib/d2-i18n/LanguageContext';

// Header halaman D2 (Recruitment Pipeline), kini memakai navbar bersama bergaya CRM.
// Fitur D2 yang dipertahankan: label halaman dinamis. Toggle bahasa & lonceng notifikasi gabungan ada di AppNavbar
// (lonceng lama D2 hanya menampilkan angka contoh "3", tanpa sumber data).
// Profil & logout dipindah ke chip akun bersama dan tombol Logout di sidebar.
export interface HeaderProps {
  /** Tidak dipakai lagi: sidebar dibuka lewat tombol menu di navbar bersama. Dipertahankan agar pemanggil lama tetap valid. */
  onMenuClick?: () => void;
  brandTitle?: string;
  badgeTitle?: string;
  userName?: string;
  userRole?: string;
  userInitials?: string;
  /** Tidak dipakai lagi: jumlah notifikasi datang dari lonceng gabungan. */
  notificationCount?: number;
}

export const Header: React.FC<HeaderProps> = ({ badgeTitle = 'HRMS' }) => {
  const pathname = usePathname();
  const { language, t } = useLanguage();

  const getPathLabel = () => {
    if (pathname?.includes('/kanban')) {
      return t('nav.recruitmentPipeline', 'Recruitment Pipeline');
    }
    if (pathname?.includes('/fit-proper')) {
      return t('nav.fitProper', 'Fit & Proper');
    }
    if (pathname?.includes('/job-openings')) {
      return language === 'id' ? 'Manajemen Lowongan Kerja' : 'Job Opening Management';
    }
    if (pathname?.includes('/job') || pathname?.includes('/register') || pathname?.includes('/registration-form')) {
      return t('nav.jobListRegister', 'Job List & Register');
    }
    return badgeTitle || t('nav.recruitmentPipeline', 'Recruitment Pipeline');
  };

  return (
    <AppNavbar
      breadcrumbs={['HRMS', getPathLabel()]}
    />
  );
};

export default Header;
