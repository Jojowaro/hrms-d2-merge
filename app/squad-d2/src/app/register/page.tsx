'use client';

import React, { useState, useRef, useTransition, useId, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  CheckCircle2,
  AlertCircle,
  FileText,
  X,
  Loader2,
  Briefcase,
  MapPin,
  ArrowLeft,
  UploadCloud,
  Check,
  Plus,
  Trash2,
  ChevronDown,
} from 'lucide-react';
import { RegistrationWayUi, JobPost } from '../../types/candidate';
import Header from '@/components/d2/Header';
import Link from 'next/link';
import { useLanguage } from '@/lib/d2-i18n/LanguageContext';

export interface SocialMediaItem {
  id: string;
  platform: string;
  handle: string;
}

const SOCIAL_MEDIA_OPTIONS = [
  'Linkedin',
  'Tiktok',
  'Youtube',
  'Github',
  'Twitter / X',
  'Instagram',
  'Other',
];

const GENDER_OPTIONS = ['Male', 'Female'] as const;
const MAX_SOCIAL_MEDIA = 6;
const MAX_SKILL_WORDS = 20;
const MAX_SKILL_WORD_LENGTH = 25;
const MAX_SKILL_TOTAL_CHARS = 200;

function RegistrationFormContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const rawJobId = searchParams.get('jobId');

  const [jobId, setJobId] = useState<string | null>(rawJobId);
  const [selectedJob, setSelectedJob] = useState<JobPost | null>(null);
  const [isJobUnavailable, setIsJobUnavailable] = useState(false);

  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('');
  const [isGenderDropdownOpen, setIsGenderDropdownOpen] = useState(false);
  const genderDropdownRef = useRef<HTMLDivElement>(null);
  const [nik, setNik] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [socialMediaList, setSocialMediaList] = useState<SocialMediaItem[]>([
    { id: 'sm-1', platform: 'Select Media Social', handle: '' },
  ]);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const socialDropdownContainerRef = useRef<HTMLDivElement>(null);
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [skills, setSkills] = useState('');
  const [registrationWay, setRegistrationWay] = useState<RegistrationWayUi>('recommendation');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [certificateFile, setCertificateFile] = useState<File | null>(null);
  const [dragActiveCert, setDragActiveCert] = useState(false);

  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ message: string; candidateId?: string } | null>(null);
  const [registeredEmailPopup, setRegisteredEmailPopup] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const certFileInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fullNameId = useId();
  const genderId = useId();
  const nikId = useId();
  const emailId = useId();
  const phoneId = useId();
  const portfolioId = useId();
  const skillsId = useId();

  // Real-time email validation helper for onChange and onBlur
  const validateEmailFormat = (val: string, isBlur: boolean = false) => {
    const trimmed = val.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!trimmed) {
      if (isBlur) {
        setClientErrors((prev) => ({
          ...prev,
          email: 'Email must be filled!',
        }));
      } else {
        setClientErrors((prev) => {
          const next = { ...prev };
          delete next.email;
          return next;
        });
      }
      return;
    }

    if (!emailRegex.test(trimmed)) {
      setClientErrors((prev) => ({
        ...prev,
        email: 'Invalid email format (example: name@domain.com).',
      }));
    } else {
      setClientErrors((prev) => {
        const next = { ...prev };
        delete next.email;
        return next;
      });
    }
  };

  // Helpers to count words & validate strict character limits on Skill Description
  const getSkillWords = (text: string): string[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    return trimmed.split(/\s+/).filter(Boolean);
  };

  const countWords = (text: string): number => getSkillWords(text).length;

  const skillWords = getSkillWords(skills);
  const wordCount = skillWords.length;
  const charCount = skills.trim().length;
  const hasOverlongWord = skillWords.some((word) => word.length > MAX_SKILL_WORD_LENGTH);

  // Handle outside click to close dropdowns
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        openDropdownId &&
        socialDropdownContainerRef.current &&
        !socialDropdownContainerRef.current.contains(event.target as Node)
      ) {
        setOpenDropdownId(null);
      }
      if (
        isGenderDropdownOpen &&
        genderDropdownRef.current &&
        !genderDropdownRef.current.contains(event.target as Node)
      ) {
        setIsGenderDropdownOpen(false);
      }
    }
    if (openDropdownId || isGenderDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [openDropdownId, isGenderDropdownOpen]);

  // Auto-scroll to top when server validation error (e.g. duplicate application) occurs
  useEffect(() => {
    if (serverError) {
      const banner = document.getElementById('server-error-banner');
      if (banner) {
        banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [serverError]);

  // Find job information via /api/squad-d2/jobs endpoint if jobId is present (must be Active in D1 & Open in d2_job_openings)
  useEffect(() => {
    let active = true;
    if (rawJobId) {
      setJobId(rawJobId);
      setIsJobUnavailable(false);

      fetch(`/api/squad-d2/jobs?id=${encodeURIComponent(rawJobId)}`)
        .then(async (res) => {
          const json = await res.json().catch(() => null);
          if (!active) return;
          if (res.ok && json?.success && json.data) {
            setSelectedJob(json.data);
            setIsJobUnavailable(false);
          } else {
            setSelectedJob(null);
            setIsJobUnavailable(true);
          }
        })
        .catch((err) => {
          console.warn('Failed to fetch job metadata from API:', err);
          if (active) {
            setSelectedJob(null);
            setIsJobUnavailable(true);
          }
        });
    } else {
      setSelectedJob(null);
      setJobId(null);
      setIsJobUnavailable(false);
    }
    return () => {
      active = false;
    };
  }, [rawJobId]);

  // Validate form fields locally before submission
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!fullName.trim()) {
      errors.fullName = 'Full Name must be filled!';
    } else if (fullName.trim().length < 2) {
      errors.fullName = 'Full name must be at least 2 characters!';
    } else if (!/^[a-zA-Z\s'’]+$/.test(fullName.trim())) {
      errors.fullName = 'Invalid Format, must contain letters only';
    }

    if (!gender || !GENDER_OPTIONS.includes(gender as (typeof GENDER_OPTIONS)[number])) {
      errors.gender = 'Gender must be selected!';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim()) {
      errors.email = 'Email must be filled!';
    } else if (!emailRegex.test(email.trim())) {
      errors.email = 'Invalid email format (example: name@domain.com).';
    }

    // NIK is mandatory, must be 16 digits numerical
    if (!nik.trim()) {
      errors.nik = 'NIK must be filled!';
    } else if (!/^\d{16}$/.test(nik.trim())) {
      errors.nik = 'NIK must be exactly 16 digits numerical.';
    }

    // Phone Number is mandatory
    if (!phoneNumber.trim()) {
      errors.phoneNumber = 'Phone Number must be filled!';
    } else if (!/^[0-9+\s-]{8,20}$/.test(phoneNumber.trim())) {
      errors.phoneNumber = 'Invalid phone number format.';
    }

    // Social Media Accounts are mandatory (at least 1 account filled, max 6 accounts)
    const filledSocialMedias = socialMediaList.filter((s) => s.handle.trim());
    if (socialMediaList.length > MAX_SOCIAL_MEDIA || filledSocialMedias.length > MAX_SOCIAL_MEDIA) {
      errors.socialMedia = `Maximum ${MAX_SOCIAL_MEDIA} social media accounts allowed.`;
    } else if (filledSocialMedias.length === 0) {
      errors.socialMedia = 'Social Media must be filled!';
    } else {
      const hasUnselected = filledSocialMedias.some(
        (s) => !s.platform || s.platform === 'Select Media Social'
      );
      if (hasUnselected) {
        errors.socialMedia = 'Silakan pilih jenis media sosial untuk akun yang diisi.';
      }
    }

    // Skill Portofolio Link is mandatory
    if (!portfolioUrl.trim()) {
      errors.portfolioUrl = 'Skill Portofolio Link must be filled!';
    }

    // Skills description is mandatory, max 20 words, max 25 chars per word, max 200 chars total
    const trimmedSkills = skills.trim();
    const currentSkillWords = getSkillWords(skills);
    if (!trimmedSkills) {
      errors.skills = 'Skill description must be filled!';
    } else if (trimmedSkills.length > MAX_SKILL_TOTAL_CHARS) {
      errors.skills = `Skill description cannot exceed ${MAX_SKILL_TOTAL_CHARS} characters (current: ${trimmedSkills.length} characters)!`;
    } else if (currentSkillWords.length > MAX_SKILL_WORDS) {
      errors.skills = `Skill description cannot exceed ${MAX_SKILL_WORDS} words (current: ${currentSkillWords.length} words)!`;
    } else if (currentSkillWords.some((word) => word.length > MAX_SKILL_WORD_LENGTH)) {
      errors.skills = `Each word in skill description cannot exceed ${MAX_SKILL_WORD_LENGTH} characters!`;
    }

    // CV file is mandatory (PDF, max 5 MB)
    if (!selectedFile) {
      errors.cvFile = 'Curriculum Vitae (PDF) must be uploaded!';
    } else {
      if (!selectedFile.name.toLowerCase().endsWith('.pdf') && selectedFile.type !== 'application/pdf') {
        errors.cvFile = 'Invalid file format. The resume must be in .pdf format.';
      }
      if (selectedFile.size > 5 * 1024 * 1024) {
        errors.cvFile = 'The CV file size exceeds the 5 MB limit!';
      }
    }

    // Certificate is optional, but if uploaded, must be PDF and <= 5MB
    if (certificateFile) {
      if (!certificateFile.name.toLowerCase().endsWith('.pdf') && certificateFile.type !== 'application/pdf') {
        errors.certificateFile = 'Invalid file format. The certificate must be in .pdf format.';
      }
      if (certificateFile.size > 5 * 1024 * 1024) {
        errors.certificateFile = 'The certificate file size exceeds the 5 MB limit!';
      }
    }

    if (!registrationWay) {
      errors.registrationWay = 'Select one of the registration options.';
    }

    setClientErrors(errors);
    if (Object.keys(errors).length > 0) {
      scrollToFirstError(errors);
      return false;
    }
    return true;
  };

  const FIELD_ORDER = [
    'fullName',
    'gender',
    'email',
    'nik',
    'phoneNumber',
    'socialMedia',
    'portfolioUrl',
    'skills',
    'cvFile',
    'certificateFile',
    'registrationWay',
  ] as const;

  const scrollToFirstError = (errors: Record<string, string>) => {
    const firstErrorKey = FIELD_ORDER.find((key) => Boolean(errors[key]));
    if (!firstErrorKey) return;

    setTimeout(() => {
      const element = document.getElementById(`field-${firstErrorKey}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = element.querySelector(
          'input:not([type="hidden"]):not([type="file"]), textarea, button'
        ) as HTMLElement | null;
        if (
          focusable &&
          !focusable.classList.contains('hidden') &&
          !focusable.classList.contains('sr-only')
        ) {
          focusable.focus({ preventScroll: true });
        }
      }
    }, 60);
  };

  const handleFileChange = (file: File | null) => {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setClientErrors((prev) => ({
        ...prev,
        cvFile: 'Invalid file format. The resume must be in .pdf format.',
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setClientErrors((prev) => ({
        ...prev,
        cvFile: 'The CV file size exceeds the 5 MB limit.',
      }));
      return;
    }

    setClientErrors((prev) => {
      const next = { ...prev };
      delete next.cvFile;
      return next;
    });
    setSelectedFile(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleCertFileChange = (file: File | null) => {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setClientErrors((prev) => ({
        ...prev,
        certificateFile: 'Invalid file format. The certificate must be in .pdf format.',
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setClientErrors((prev) => ({
        ...prev,
        certificateFile: 'The certificate file size exceeds the 5 MB limit.',
      }));
      return;
    }

    setClientErrors((prev) => {
      const next = { ...prev };
      delete next.certificateFile;
      return next;
    });
    setCertificateFile(file);
  };

  const handleCertDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActiveCert(true);
    } else if (e.type === 'dragleave') {
      setDragActiveCert(false);
    }
  };

  const handleCertDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActiveCert(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleCertFileChange(e.dataTransfer.files[0]);
    }
  };

  const addSocialMedia = () => {
    setSocialMediaList((prev) => {
      if (prev.length >= MAX_SOCIAL_MEDIA) return prev;
      return [
        ...prev,
        {
          id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          platform: 'Select Media Social',
          handle: '',
        },
      ];
    });
  };

  const removeSocialMedia = (id: string) => {
    setSocialMediaList((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((item) => item.id !== id);
    });
  };

  const updateSocialMediaPlatform = (id: string, platform: string) => {
    setSocialMediaList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, platform } : item))
    );
  };

  const updateSocialMediaHandle = (id: string, handle: string) => {
    setSocialMediaList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, handle } : item))
    );
    if (clientErrors.socialMedia) {
      setClientErrors((prev) => {
        const next = { ...prev };
        delete next.socialMedia;
        return next;
      });
    }
  };

  const resetForm = () => {
    setFullName('');
    setGender('');
    setIsGenderDropdownOpen(false);
    setNik('');
    setEmail('');
    setPhoneNumber('');
    setSocialMediaList([{ id: 'sm-1', platform: 'Select Media Social', handle: '' }]);
    setPortfolioUrl('');
    setSkills('');
    setRegistrationWay('recommendation');
    setSelectedFile(null);
    setCertificateFile(null);
    setClientErrors({});
    setServerError(null);
    setSuccessInfo(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (certFileInputRef.current) {
      certFileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    if (!validateForm()) {
      return;
    }

    if (!selectedFile) return;

    const combinedSocialMedia = socialMediaList
      .filter((s) => s.handle.trim() && s.platform !== 'Select Media Social')
      .map((s) => `${s.platform}: ${s.handle.trim()}`)
      .join(', ');

    const formData = new FormData();
    formData.append('fullName', fullName);
    formData.append('gender', gender);
    formData.append('nik', nik.trim());
    formData.append('email', email);
    formData.append('phoneNumber', phoneNumber.trim());
    formData.append('socialMedia', combinedSocialMedia);
    formData.append('portfolioUrl', portfolioUrl.trim());
    formData.append('skills', skills.trim());
    formData.append('registrationWay', registrationWay);
    if (jobId) {
      formData.append('jobId', jobId);
    }
    formData.append('cvFile', selectedFile);
    if (certificateFile) {
      formData.append('certificateFile', certificateFile);
    }

    const submittedEmail = email.trim();

    startTransition(async () => {
      try {
        // Send directly to the /api/squad-d2/register endpoint
        const response = await fetch('/api/squad-d2/register', {
          method: 'POST',
          body: formData,
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          if (result.errors) {
            const mappedErrors: Record<string, string> = {};
            Object.entries(result.errors).forEach(([k, msgs]) => {
              mappedErrors[k] = Array.isArray(msgs) ? msgs.join(', ') : String(msgs);
            });
            setClientErrors(mappedErrors);
          }
          setServerError(result.message || 'Gagal mengirim pendaftaran.');
          setTimeout(() => {
            const banner = document.getElementById('server-error-banner');
            if (banner) {
              banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }, 50);
        } else {
          setRegisteredEmailPopup(submittedEmail);
          setSuccessInfo({
            message: result.message,
            candidateId: result.candidateId,
          });
          resetForm();
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Terjadi kendala jaringan saat mengirim form';
        setServerError(msg);
      }
    });
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col text-slate-800 font-sans antialiased w-full overflow-x-hidden">
      {/* Top Navbar */}
      {/* <Header /> */}

      {/* Main Page Body Container - Full Width from Left to Right */}
      <main className="flex-1 flex flex-col min-w-0 w-full px-3.5 sm:px-6 md:px-8 lg:px-10 xl:px-12 py-4 sm:py-8">
        {/* Back Link to Job List */}
        <div className="mb-4">
          <button
            type="button"
            onClick={() => router.push('/jobs')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back', 'Kembali')}</span>
          </button>
        </div>

        {/* Page Title & Subtitle */}
        <div className="mb-5 sm:mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0d1527] tracking-tight">
            REGISTRATION FORM
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Multi-track candidate application portal for PT Andima Transportindo.
          </p>
        </div>

        {/* Closed / Unavailable Job Notice */}
        {isJobUnavailable && (
          <div className="mb-5 sm:mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs w-full">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm">
                <p className="font-bold text-rose-950">Lowongan Sedang Ditutup atau Tidak Tersedia</p>
                <p className="text-rose-800 mt-0.5">
                  Posisi yang dipilih sedang tidak dibuka untuk pendaftaran. Silakan pilih lowongan lain yang tersedia di halaman Job List.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push('/jobs')}
              className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-4 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              Lihat Job List
            </button>
          </div>
        )}

        {/* Selected Job Post Banner */}
        {selectedJob && (
          <div className="mb-5 sm:mb-6 p-3.5 sm:p-5 rounded-2xl bg-blue-50/90 border border-blue-200/90 text-blue-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-2xs animate-in fade-in duration-200 w-full">
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Briefcase className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100 px-2 py-0.5 rounded-md">
                    Selected Position
                  </span>
                  {selectedJob.location && (
                    <span className="text-xs text-blue-800 flex items-center gap-1 font-medium">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{selectedJob.location}</span>
                    </span>
                  )}
                </div>
                <h2 className="font-extrabold text-slate-900 text-base sm:text-lg mt-0.5 truncate">
                  {selectedJob.title}
                </h2>
                {selectedJob.department && (
                  <p className="text-xs text-slate-600 truncate">
                    {selectedJob.department}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push('/jobs')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-white hover:bg-blue-50 px-4 py-2 rounded-xl border border-blue-200 transition-colors shrink-0 shadow-2xs self-end sm:self-center cursor-pointer"
            >
              Change Position
            </button>
          </div>
        )}

        {/* Success Banner */}
        {successInfo && (
          <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3 sm:gap-4 shadow-xs animate-in fade-in duration-200 w-full">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-bold text-emerald-950 text-base">Pendaftaran Berhasil Terkirim!</h3>
              <p className="text-sm text-emerald-800 mt-1">{successInfo.message}</p>
              {successInfo.candidateId && (
                <p className="text-xs text-emerald-700 mt-2 font-mono bg-emerald-100/70 inline-block px-2.5 py-1 rounded-md">
                  Candidate ID: {successInfo.candidateId}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSuccessInfo(null)}
              className="text-emerald-700 hover:text-emerald-950 p-1 cursor-pointer"
              aria-label="Tutup notifikasi sukses"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Server Error Alert */}
        {serverError && (
          <div
            id="server-error-banner"
            tabIndex={-1}
            className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3 shadow-xs animate-in fade-in duration-200 w-full scroll-mt-28 outline-hidden"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="font-bold text-rose-950 text-sm">Gagal Mengirim Formulir</h4>
              <p className="text-xs text-rose-800 mt-1 leading-relaxed">{serverError}</p>
            </div>
            <button
              type="button"
              onClick={() => setServerError(null)}
              className="text-rose-700 hover:text-rose-950 p-1 cursor-pointer"
              aria-label="Tutup pesan error"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Main White Card Container - Full Width */}
        <div className="w-full bg-white rounded-2xl md:rounded-3xl border border-slate-200/90 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-4 sm:p-8 md:p-10">
          <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-5 sm:space-y-7 w-full">
            {/* FIELD 1: FULL NAME */}
            <div id="field-fullName" className="w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label htmlFor={fullNameId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  FULL NAME*
                </label>
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 w-full ${
                  clientErrors.fullName ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]' : ''
                }`}
              >
                <input
                  id={fullNameId}
                  name="fullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (clientErrors.fullName) {
                      setClientErrors((prev) => {
                        const n = { ...prev };
                        delete n.fullName;
                        return n;
                      });
                    }
                  }}
                  placeholder="Enter Name"
                  className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                  disabled={isPending}
                />
              </div>
              {clientErrors.fullName && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.fullName}</span>
                </p>
              )}
            </div>

            {/* FIELD 1B: GENDER (Dropdown Male / Female) */}
            <div
              id="field-gender"
              ref={genderDropdownRef}
              className={`w-full scroll-mt-28 relative ${isGenderDropdownOpen ? 'z-40' : 'z-20'}`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label htmlFor={genderId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  GENDER*
                </label>
              </div>

              <div className="relative w-full">
                <button
                  id={genderId}
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isGenderDropdownOpen}
                  onClick={() => setIsGenderDropdownOpen((prev) => !prev)}
                  disabled={isPending}
                  className={`w-full h-14 md:h-16 px-4 sm:px-5 bg-[#F6F7FF] border border-neutral-700 rounded-2xl flex items-center justify-between shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus:outline-none focus:border-[#3b82f6] focus:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus:ring-2 focus:ring-[#3b82f6]/20 transition-all duration-150 cursor-pointer select-none text-left ${
                    clientErrors.gender
                      ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]'
                      : isGenderDropdownOpen
                      ? 'border-[#3b82f6] ring-2 ring-[#3b82f6]/20 shadow-[1px_3px_0px_rgba(59,130,246,0.6)]'
                      : ''
                  }`}
                >
                  <span
                    className={
                      !gender
                        ? 'text-neutral-400 font-normal text-sm md:text-base'
                        : 'text-slate-800 font-normal text-sm md:text-base'
                    }
                  >
                    {gender || 'Select Gender'}
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 transition-transform duration-200 shrink-0 ${
                      isGenderDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isGenderDropdownOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 top-full mt-2 w-full bg-white rounded-3xl border border-slate-200/90 shadow-2xl overflow-y-auto max-h-60 z-50 animate-in fade-in zoom-in-95 duration-100 select-none"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setGender('');
                        setIsGenderDropdownOpen(false);
                      }}
                      className={`w-full text-left px-5 py-3.5 text-sm md:text-base border-b border-slate-100 transition-colors cursor-pointer ${
                        !gender
                          ? 'bg-slate-50 text-slate-400 font-normal'
                          : 'text-slate-400 font-normal hover:bg-slate-50'
                      }`}
                    >
                      Select Gender
                    </button>
                    {GENDER_OPTIONS.map((option) => {
                      const isSelected = gender === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setGender(option);
                            setIsGenderDropdownOpen(false);
                            if (clientErrors.gender) {
                              setClientErrors((prev) => {
                                const n = { ...prev };
                                delete n.gender;
                                return n;
                              });
                            }
                          }}
                          className={`w-full text-left px-5 py-3.5 text-bas md:text-lg border-b border-slate-100 last:border-b-0 transition-colors cursor-pointer flex items-center justify-between ${
                            isSelected
                              ? 'bg-[#d9dfe8] text-[#0f172a]'
                              : 'bg-white hover:bg-slate-50 text-[#334155]'
                          }`}
                        >
                          <span>{option}</span>
                          {isSelected && <Check className="w-4 h-4 text-[#1d4ed8] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {clientErrors.gender && (
                <p className="mt-2 text-sm text-rose-600 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.gender}</span>
                </p>
              )}
            </div>

            {/* FIELD 2: EMAIL */}
            <div id="field-email" className="w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label htmlFor={emailId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  EMAIL*
                </label>
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 w-full ${
                  clientErrors.email ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]' : ''
                }`}
              >
                <input
                  id={emailId}
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEmail(val);
                    validateEmailFormat(val, false);
                  }}
                  onBlur={(e) => {
                    validateEmailFormat(e.target.value, true);
                  }}
                  placeholder="Enter Email"
                  className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                  disabled={isPending}
                />
              </div>
              {clientErrors.email && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.email}</span>
                </p>
              )}
            </div>

            {/* FIELD 3: NIK */}
            <div id="field-nik" className="w-full scroll-mt-28">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                  <label htmlFor={nikId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                    NIK*
                  </label>
                </div>
                {/* <span className="text-xs text-slate-500 font-medium">Kunci Pendeteksi Sekunder (16 Digit)</span> */}
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 w-full ${
                  clientErrors.nik ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]' : ''
                }`}
              >
                <input
                  id={nikId}
                  name="nik"
                  type="text"
                  maxLength={16}
                  value={nik}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '');
                    setNik(val);
                    if (clientErrors.nik) {
                      setClientErrors((prev) => {
                        const n = { ...prev };
                        delete n.nik;
                        return n;
                      });
                    }
                  }}
                  placeholder="Enter NIK"
                  className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                  disabled={isPending}
                />
              </div>
              {clientErrors.nik && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.nik}</span>
                </p>
              )}
            </div>

            {/* FIELD 4: PHONE NUMBER (Must Filled!) */}
            <div id="field-phoneNumber" className="w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label htmlFor={phoneId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  PHONE NUMBER*
                </label>
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 w-full ${
                  clientErrors.phoneNumber ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]' : ''
                }`}
              >
                <input
                  id={phoneId}
                  name="phoneNumber"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    if (clientErrors.phoneNumber) {
                      setClientErrors((prev) => {
                        const n = { ...prev };
                        delete n.phoneNumber;
                        return n;
                      });
                    }
                  }}
                  placeholder="Enter Phone Number"
                  className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                  disabled={isPending}
                />
              </div>
              {clientErrors.phoneNumber && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.phoneNumber}</span>
                </p>
              )}
            </div>

            {/* FIELD 5: SOCIAL MEDIA ACCOUNTS (Dynamic per-platform, max 6) */}
            <div id="field-socialMedia" className="w-full scroll-mt-28">
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                  <label className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                    SOCIAL MEDIA ACCOUNTS*
                  </label>
                </div>
                <span className="text-xs text-slate-500 font-medium">
                  Max {MAX_SOCIAL_MEDIA} accounts ({socialMediaList.length}/{MAX_SOCIAL_MEDIA})
                </span>
              </div>

              <div ref={socialDropdownContainerRef} className="space-y-3">
                {socialMediaList.map((item) => (
                  <div
                    key={item.id}
                    className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 relative ${
                      openDropdownId === item.id ? 'z-30' : 'z-10'
                    }`}
                  >
                    {/* Platform Selector with Custom Dropdown matching Image */}
                    <div className="relative w-full sm:w-56 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenDropdownId((prev) => (prev === item.id ? null : item.id))
                        }
                        disabled={isPending}
                        className={`w-full h-14 md:h-16 px-4 sm:px-5 bg-[#F6F7FF] border border-neutral-700 rounded-2xl flex items-center justify-between shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus:outline-none focus:border-[#3b82f6] focus:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus:ring-2 focus:ring-[#3b82f6]/20 transition-all duration-150 cursor-pointer select-none text-left ${
                          openDropdownId === item.id ? 'border-[#3b82f6] ring-2 ring-[#3b82f6]/20 shadow-[1px_3px_0px_rgba(59,130,246,0.6)] bg-[#0000]' : ''
                        }`}
                      >
                        <span
                          className={`truncate pr-2 ${
                            item.platform === 'Select Media Social'
                              ? 'text-neutral-400 font-normal text-sm md:text-base'
                              : 'text-slate-800 font-bold text-sm md:text-base'
                          }`}
                        >
                          {item.platform}
                        </span>
                        <ChevronDown
                          className={`w-5 h-5 text-slate-500 transition-transform duration-200 shrink-0 ${
                            openDropdownId === item.id ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {/* Dropdown Menu Popup matching reference design */}
                      {openDropdownId === item.id && (
                        <div className="absolute left-0 top-full mt-2 w-full min-w-[200px] sm:min-w-[240px] bg-white rounded-3xl border border-slate-200/90 shadow-2xl overflow-y-auto max-h-60 z-50 animate-in fade-in zoom-in-95 duration-100 select-none">
                          {/* Placeholder / Default Option */}
                          <button
                            type="button"
                            onClick={() => {
                              updateSocialMediaPlatform(item.id, 'Select Media Social');
                              setOpenDropdownId(null);
                            }}
                            className={`w-full text-left px-5 py-3.5 text-sm md:text-base border-b border-slate-100 transition-colors cursor-pointer ${
                              item.platform === 'Select Media Social'
                                ? 'bg-slate-50 text-slate-400 font-medium'
                                : 'text-slate-400 font-normal hover:bg-slate-50'
                            }`}
                          >
                            Select Media Social
                          </button>

                          {/* Social Media Options */}
                          {SOCIAL_MEDIA_OPTIONS.map((plat) => {
                            const isSelected = item.platform === plat;
                            return (
                              <button
                                key={plat}
                                type="button"
                                onClick={() => {
                                  updateSocialMediaPlatform(item.id, plat);
                                  setOpenDropdownId(null);
                                }}
                                className={`w-full text-left px-5 py-3.5 text-base md:text-lg font-bold border-b border-slate-100 last:border-b-0 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#d9dfe8] text-[#0f172a]'
                                    : 'bg-white hover:bg-slate-50 text-[#334155]'
                                }`}
                              >
                                {plat}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Handle or URL Input */}
                    <div
                      className={`relative flex-1 rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 ${
                        clientErrors.socialMedia && !item.handle.trim()
                          ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]'
                          : ''
                      }`}
                    >
                      <input
                        type="text"
                        value={item.handle}
                        onChange={(e) => updateSocialMediaHandle(item.id, e.target.value)}
                        placeholder={
                          item.platform && item.platform !== 'Select Media Social'
                            ? `Enter ${item.platform} username or URL (e.g. @username)`
                            : 'Enter username or URL (e.g. @username)'
                        }
                        className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                        disabled={isPending}
                      />
                    </div>

                    {/* Delete button if more than 1 */}
                    {socialMediaList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSocialMedia(item.id)}
                        disabled={isPending}
                        className="h-12 sm:h-14 md:h-16 px-4 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
                        title="Hapus akun ini"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Add More Social Media Button (Limited to 6) */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={addSocialMedia}
                    disabled={isPending || socialMediaList.length >= MAX_SOCIAL_MEDIA}
                    className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl border transition-all shadow-2xs ${
                      socialMediaList.length >= MAX_SOCIAL_MEDIA
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'text-blue-600 hover:text-blue-700 bg-blue-50/80 hover:bg-blue-100/80 border-blue-200/80 active:scale-[0.98] cursor-pointer'
                    }`}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>
                      {socialMediaList.length >= MAX_SOCIAL_MEDIA
                        ? `Maximum ${MAX_SOCIAL_MEDIA} Social Media Accounts Reached`
                        : 'Add Sosial Media Account'}
                    </span>
                  </button>
                </div>
              </div>

              {clientErrors.socialMedia && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.socialMedia}</span>
                </p>
              )}
            </div>

            {/* FIELD 6: SKILL PORTOFOLIO LINK (e.g GITHUB, BEHANCE) */}
            <div id="field-portfolioUrl" className="w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label htmlFor={portfolioId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  SKILL PORTOFOLIO LINK (e.g GITHUB, BEHANCE)*
                </label>
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:shadow-[1px_3px_0px_rgba(59,130,246,0.6)] focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 w-full ${
                  clientErrors.portfolioUrl ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)]' : ''
                }`}
              >
                <input
                  id={portfolioId}
                  name="portfolioUrl"
                  type="text"
                  value={portfolioUrl}
                  onChange={(e) => {
                    setPortfolioUrl(e.target.value);
                    if (clientErrors.portfolioUrl) {
                      setClientErrors((prev) => {
                        const n = { ...prev };
                        delete n.portfolioUrl;
                        return n;
                      });
                    }
                  }}
                  placeholder="Enter Link"
                  className="w-full h-14 md:h-16 px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 focus:outline-none rounded-2xl"
                  disabled={isPending}
                />
              </div>
              {clientErrors.portfolioUrl && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.portfolioUrl}</span>
                </p>
              )}
            </div>

            {/* FIELD 7: SKILL DESCRIPTION (Must filled, Max 20 Words, Max 25 Chars/Word, Max 200 Chars Total) */}
            <div id="field-skills" className="w-full scroll-mt-28">
              <div className="flex items-start sm:items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0 mt-1 sm:mt-0" />
                <label htmlFor={skillsId} className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase leading-snug">
                  SKILL DESCRIPTION (Please tell your confidence skill based on your experience in 20 Words)*
                </label>
              </div>

              <div
                className={`relative rounded-2xl border border-neutral-700 bg-[#F6F7FF] transition-all duration-150 shadow-[1px_2px_0px_rgba(0,0,0,0.35)] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-[#3b82f6]/20 focus-within:shadow-none w-full overflow-hidden ${
                  clientErrors.skills || hasOverlongWord || wordCount > MAX_SKILL_WORDS || charCount > MAX_SKILL_TOTAL_CHARS
                    ? 'border-rose-500 shadow-[1px_2px_0px_rgba(239,68,68,0.4)] focus-within:border-rose-500 focus-within:ring-rose-500/20'
                    : ''
                }`}
              >
                <textarea
                  id={skillsId}
                  name="skills"
                  rows={2}
                  maxLength={MAX_SKILL_TOTAL_CHARS}
                  value={skills}
                  style={{ outline: 'none' }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSkills(nextVal);

                    const nextWords = getSkillWords(nextVal);
                    const nextTrimmedLen = nextVal.trim().length;
                    const nextOverlong = nextWords.some((w) => w.length > MAX_SKILL_WORD_LENGTH);

                    if (nextTrimmedLen > MAX_SKILL_TOTAL_CHARS) {
                      setClientErrors((prev) => ({
                        ...prev,
                        skills: `Skill description cannot exceed ${MAX_SKILL_TOTAL_CHARS} characters (current: ${nextTrimmedLen} characters)!`,
                      }));
                    } else if (nextWords.length > MAX_SKILL_WORDS) {
                      setClientErrors((prev) => ({
                        ...prev,
                        skills: `Skill description cannot exceed ${MAX_SKILL_WORDS} words (current: ${nextWords.length} words)!`,
                      }));
                    } else if (nextOverlong) {
                      setClientErrors((prev) => ({
                        ...prev,
                        skills: `Each word in skill description cannot exceed ${MAX_SKILL_WORD_LENGTH} characters!`,
                      }));
                    } else if (clientErrors.skills) {
                      setClientErrors((prev) => {
                        const n = { ...prev };
                        delete n.skills;
                        return n;
                      });
                    }
                  }}
                  placeholder={`Input Skill (max ${MAX_SKILL_WORDS})`}
                  className="block w-full min-h-[3.5rem] md:min-h-[4rem] py-3.5 md:py-4 px-4 sm:px-5 bg-transparent text-sm md:text-base font-normal text-slate-800 placeholder:text-neutral-400 border-0 outline-none focus:outline-none focus-visible:outline-none rounded-2xl resize-none leading-relaxed"
                  disabled={isPending}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mt-2 px-1">
                {clientErrors.skills ? (
                  <p className="text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                    <span>{clientErrors.skills}</span>
                  </p>
                ) : (
                  <span className="text-xs text-slate-400 font-medium">
                    Max {MAX_SKILL_WORD_LENGTH} chars/word
                  </span>
                )}
                <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                  <span
                    className={`text-xs sm:text-sm font-bold ${
                      wordCount > MAX_SKILL_WORDS || hasOverlongWord ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  >
                    {wordCount}/{MAX_SKILL_WORDS} words
                  </span>
                </div>
              </div>
            </div>

            {/* ================================================================= */}
            {/* FIELD 8: CURRICULUM VITAE (PDF) - FULL WIDTH DROPZONE             */}
            {/* ================================================================= */}
            <div id="field-cvFile" className="w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  CURRICULUM VITAE (PDF)*
                </label>
              </div>

              {/* Upload Dropzone Box (Full Width, Matching Mockup) */}
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative w-full rounded-2xl border-2 border-dashed transition-all duration-200 flex flex-col items-center justify-center p-6 sm:p-10 md:p-14 cursor-pointer ${
                  dragActive
                    ? 'border-[#3b82f6] bg-[#EEF2FF] shadow-[1px_3px_0px_rgba(59,130,246,0.6)] scale-[0.995]'
                    : clientErrors.cvFile
                    ? 'border-rose-500 bg-rose-50/30'
                    : 'border-neutral-700 bg-[#F6F7FF] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 hover:shadow-[1px_2px_0px_rgba(59,130,246,0.35)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileChange(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                  disabled={isPending}
                />

                {/* Upload Icon (Tray with arrow up) */}
                <div className="mb-3 text-neutral-600 flex items-center justify-center">
                  <svg
                    className="w-12 h-12 sm:w-14 sm:h-14"
                    viewBox="0 0 56 56"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M28 10L16 22H24V34H32V22H40L28 10Z"
                      fill="currentColor"
                    />
                    <path
                      d="M12 36V44H44V36H40V40H16V36H12Z"
                      fill="currentColor"
                    />
                  </svg>
                </div>

                <p className="text-sm md:text-base font-bold tracking-widest text-neutral-600 uppercase text-center">
                  UPLOAD YOUR FILE HERE
                </p>
                <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase text-center mt-1">
                  MAX 5 MB
                </p>

                {/* Selected File Card Preview */}
                {selectedFile && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-4 flex items-center gap-3 bg-white px-4 py-2.5 rounded-xl border border-slate-300 shadow-sm text-xs font-semibold text-slate-800 max-w-full"
                  >
                    <FileText className="w-4 h-4 text-[#3b82f6] shrink-0" />
                    <span className="truncate max-w-[180px] sm:max-w-xs md:max-w-md">{selectedFile.name}</span>
                    <span className="text-slate-400 font-normal shrink-0">
                      ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="text-slate-400 hover:text-rose-600 p-1 rounded-full ml-1"
                      aria-label="Hapus file terpilih"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {clientErrors.cvFile && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.cvFile}</span>
                </p>
              )}
            </div>

            {/* ================================================================= */}
            {/* FIELD 9: CERTIFICATE (PDF) - OPTIONAL DROPZONE                    */}
            {/* ================================================================= */}
            <div id="field-certificateFile" className="w-full scroll-mt-28">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                  <label className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                    CERTIFICATE (PDF)
                  </label>
                </div>
                <span className="text-xs text-slate-500 font-medium">Optional</span>
              </div>

              {/* Upload Dropzone Box (Full Width, Matching Mockup) */}
              <div
                onDragEnter={handleCertDrag}
                onDragLeave={handleCertDrag}
                onDragOver={handleCertDrag}
                onDrop={handleCertDrop}
                onClick={() => certFileInputRef.current?.click()}
                className={`relative w-full rounded-2xl border-2 border-dashed transition-all duration-200 flex flex-col items-center justify-center p-6 sm:p-10 md:p-14 cursor-pointer ${
                  dragActiveCert
                    ? 'border-[#3b82f6] bg-[#EEF2FF] shadow-[1px_3px_0px_rgba(59,130,246,0.6)] scale-[0.995]'
                    : clientErrors.certificateFile
                    ? 'border-rose-500 bg-rose-50/30'
                    : 'border-neutral-700 bg-[#F6F7FF] hover:border-[#3b82f6] hover:bg-[#EEF2FF]/60 hover:shadow-[1px_2px_0px_rgba(59,130,246,0.35)]'
                }`}
              >
                <input
                  ref={certFileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleCertFileChange(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                  disabled={isPending}
                />

                {/* Upload Icon (Tray with arrow up) */}
                <div className="mb-3 text-neutral-600 flex items-center justify-center">
                  <svg
                    className="w-12 h-12 sm:w-14 sm:h-14"
                    viewBox="0 0 56 56"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M28 10L16 22H24V34H32V22H40L28 10Z"
                      fill="currentColor"
                    />
                    <path
                      d="M12 36V44H44V36H40V40H16V36H12Z"
                      fill="currentColor"
                    />
                  </svg>
                </div>

                <p className="text-sm md:text-base font-bold tracking-widest text-neutral-600 uppercase text-center">
                  UPLOAD YOUR FILE HERE
                </p>
                <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase text-center mt-1">
                  MAX 5 MB
                </p>

                {/* Selected File Card Preview */}
                {certificateFile && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-4 flex items-center gap-3 bg-white px-4 py-2.5 rounded-xl border border-slate-300 shadow-sm text-xs font-semibold text-slate-800 max-w-full"
                  >
                    <FileText className="w-4 h-4 text-[#3b82f6] shrink-0" />
                    <span className="truncate max-w-[180px] sm:max-w-xs md:max-w-md">{certificateFile.name}</span>
                    <span className="text-slate-400 font-normal shrink-0">
                      ({(certificateFile.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCertificateFile(null);
                        if (certFileInputRef.current) certFileInputRef.current.value = '';
                      }}
                      className="text-slate-400 hover:text-rose-600 p-1 rounded-full ml-1"
                      aria-label="Hapus sertifikat terpilih"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {clientErrors.certificateFile && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.certificateFile}</span>
                </p>
              )}
            </div>

            {/* ================================================================= */}
            {/* FIELD 10: REGISTRATION WAY (Matching Image 1)                     */}
            {/* ================================================================= */}
            <div id="field-registrationWay" className="pt-1 w-full scroll-mt-28">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-3 h-3 rounded-full bg-[#3b82f6] shrink-0" />
                <label className="text-sm md:text-[15px] font-bold tracking-wide text-slate-800 uppercase">
                  REGISTRATION WAY* 
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4 sm:gap-8 pl-1">
                {/* Option 1: Scouting */}
                <label className="flex items-center gap-2.5 cursor-pointer select-none group">
                  <div className="relative flex items-center justify-center">
                    <input
                      type="radio"
                      name="registrationWay"
                      value="scouting"
                      checked={registrationWay === 'scouting'}
                      onChange={() => setRegistrationWay('scouting')}
                      className="sr-only"
                      disabled={isPending}
                    />
                    <div
                      className={`w-5 h-5 rounded-full border-2 transition-all flex items-center justify-center ${
                        registrationWay === 'scouting'
                          ? 'border-[#3b82f6] bg-white'
                          : 'border-slate-400 group-hover:border-[#3b82f6] bg-white'
                      }`}
                    >
                      {registrationWay === 'scouting' && (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
                      )}
                    </div>
                  </div>
                  <span className="text-sm font-medium text-slate-700">Scouting</span>
                </label>

                {/* Option 2: Recommendation */}
                <label className="flex items-center gap-2.5 cursor-pointer select-none group">
                  <div className="relative flex items-center justify-center">
                    <input
                      type="radio"
                      name="registrationWay"
                      value="recommendation"
                      checked={registrationWay === 'recommendation'}
                      onChange={() => setRegistrationWay('recommendation')}
                      className="sr-only"
                      disabled={isPending}
                    />
                    <div
                      className={`w-5 h-5 rounded-full border-2 transition-all flex items-center justify-center ${
                        registrationWay === 'recommendation'
                          ? 'border-[#3b82f6] bg-white'
                          : 'border-slate-400 group-hover:border-[#3b82f6] bg-white'
                      }`}
                    >
                      {registrationWay === 'recommendation' && (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
                      )}
                    </div>
                  </div>
                  <span className="text-sm font-medium text-slate-700">Recommendation</span>
                </label>
              </div>

              {clientErrors.registrationWay && (
                <p className="mt-2 text-sm text-rose-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{clientErrors.registrationWay}</span>
                </p>
              )}
            </div>

            {/* ================================================================= */}
            {/* SUBMIT BUTTON (Right Aligned, Solid Blue, Matching Image 1)       */}
            {/* ================================================================= */}
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending || isJobUnavailable}
                className={`w-full sm:w-auto bg-[#1d4ed8] hover:bg-blue-700 active:bg-blue-800 text-white font-bold rounded-xl px-12 py-3 shadow-md shadow-blue-500/20 transition-all duration-150 flex items-center justify-center gap-2 text-sm sm:text-base select-none cursor-pointer ${
                  isPending || isJobUnavailable ? 'opacity-70 cursor-not-allowed' : 'hover:scale-[1.01]'
                }`}
              >
                {isPending ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <span>Submit</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </main>

      {/* Pop up Notifikasi Pendaftaran Berhasil */}
      {registeredEmailPopup && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-[calc(100vw-32px)] sm:max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-slate-100 flex flex-col items-center text-center transform transition-all animate-in zoom-in-95 duration-200">
            {/* Tombol X untuk menutup pop up notif */}
            <button
              type="button"
              onClick={() => setRegisteredEmailPopup(null)}
              className="absolute top-4 right-4 rounded-full p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Tutup notifikasi"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Icon status */}
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4 shadow-xs">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            {/* Judul Notifikasi */}
            <h3 className="text-xl font-extrabold text-slate-900 mb-2">
              Pendaftaran Berhasil!
            </h3>

            {/* Isi Notifikasi sesuai instruksi user */}
            <p className="text-sm text-slate-600 leading-relaxed">
              Anda telah terdaftar. Silahkan check email (<span className="font-bold text-blue-600 break-all">{registeredEmailPopup}</span>) anda!
            </p>

            {/* Tombol aksi */}
            <div className="mt-6 w-full">
              <Link
                onClick={() => setRegisteredEmailPopup(null)}
                href={"/jobs"}
                className="flex items-center justify-center w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm shadow-md shadow-blue-500/20 transition-all hover:scale-[1.01]"
              >
                Tutup
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RegistrationPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      }
    >
      <RegistrationFormContent />
    </Suspense>
  );
}
