'use client';

import React from 'react';
import { Bell } from 'lucide-react';
import { usePathname } from 'next/navigation';
import AppNavbar from '@/components/AppNavbar';
import { useLanguage } from '@/lib/d2-i18n/LanguageContext';

// Header halaman D2 (Recruitment Pipeline), kini memakai navbar bersama bergaya CRM.
// Fitur D2 yang dipertahankan: label halaman dinamis, toggle bahasa EN/ID D2, dan lonceng notifikasi.
// Profil & logout dipindah ke chip akun bersama dan tombol Logout di sidebar.
export interface HeaderProps {
  /** Tidak dipakai lagi: sidebar dibuka lewat tombol menu di navbar bersama. Dipertahankan agar pemanggil lama tetap valid. */
  onMenuClick?: () => void;
  brandTitle?: string;
  badgeTitle?: string;
  userName?: string;
  userRole?: string;
  userInitials?: string;
  notificationCount?: number;
}

export const Header: React.FC<HeaderProps> = ({ badgeTitle = 'HRMS', notificationCount = 3 }) => {
  const pathname = usePathname();
  const { language, setLanguage, t } = useLanguage();

  const getPathLabel = () => {
    if (pathname?.includes('/kanban')) {
      return t('nav.recruitmentPipeline', 'Recruitment Pipeline');
    }
    if (pathname?.includes('/fit-proper')) {
      return t('nav.fitProper', 'Fit & Proper');
    }
    if (pathname?.includes('/job') || pathname?.includes('/register') || pathname?.includes('/registration-form')) {
      return t('nav.jobListRegister', 'Job List & Register');
    }
    return badgeTitle || t('nav.recruitmentPipeline', 'Recruitment Pipeline');
  };

  return (
    <AppNavbar
      breadcrumbs={['HRMS', getPathLabel()]}
      actions={[
        <div
          key="lang"
          role="group"
          aria-label={t('nav.selectLanguage', 'Select language')}
          className="inline-flex items-center rounded-full border border-[#e2e8f0] bg-[#f1f5f9] p-[3px] text-[12px] font-medium"
        >
          {(['en', 'id'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setLanguage(value)}
              aria-pressed={language === value}
              aria-label={
                value === 'en'
                  ? t('nav.switchToEnglish', 'Switch language to English')
                  : t('nav.switchToIndonesian', 'Switch language to Indonesian')
              }
              className={`cursor-pointer rounded-full px-[8px] py-[2px] text-[12px] font-medium transition-all ${
                language === value ? 'bg-white font-semibold text-[#191b22] shadow-2xs' : 'text-[#424753] hover:text-[#191b22]'
              }`}
            >
              {value.toUpperCase()}
            </button>
          ))}
        </div>,
        <div key="bell" className="relative shrink-0 p-1 text-slate-500 transition-colors hover:text-slate-700" title="Notifications">
          <Bell className="h-5 w-5" />
          {notificationCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#e63946] text-[9px] font-bold text-white shadow-xs">
              {notificationCount}
            </span>
          )}
        </div>,
      ]}
    />
  );
};

export default Header;
