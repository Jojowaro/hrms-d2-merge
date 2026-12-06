import { NextRequest, NextResponse } from 'next/server';
import { 
  getNeonSql,
  uploadApplicantCv, 
  uploadApplicantCertificate,
  insertCandidate, 
  getActiveJobPostId,
  getJobPostById 
} from '@/app/squad-d2/src/lib/supabaseServer';
import { 
  CandidateSubmissionResult, 
  normalizeRegistrationWay 
} from '@/app/squad-d2/src/types/candidate';

export const dynamic = 'force-dynamic';

// ==============================================================================
// 1. Rate Limiting Check (10 requests / IP / minute - TR-D2-001 TR-07)
// ==============================================================================
interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();

function checkRateLimit(ip: string, limit = 10, windowMs = 60 * 1000): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (record.count >= limit) {
    return false;
  }

  record.count += 1;
  return true;
}

// ==============================================================================
// 2. Input Sanitization (TR-D2-001 TR-08)
// ==============================================================================
function sanitizeText(input: string): string {
  if (!input) return '';
  return input
    .replace(/<[^>]*>/g, '')
    .trim();
}

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const MAX_SOCIAL_MEDIA_ACCOUNTS = 6;
const MAX_SKILL_WORDS = 20;
const MAX_SKILL_WORD_LENGTH = 25;
const MAX_SKILL_TOTAL_CHARS = 200;

function normalizeGender(value: string): 'Male' | 'Female' | null {
  const normalized = sanitizeText(value).toLowerCase();
  if (normalized === 'male') return 'Male';
  if (normalized === 'female') return 'Female';
  return null;
}

function countSocialMediaEntries(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;

  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.filter(Boolean).length;
    }
  } catch {
    // Fallback to delimited string format ("Platform: handle, Platform2: handle2")
  }

  return trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean).length;
}

/**
 * POST /api/squad-d2/register
 * Memproses pendaftaran pelamar multi-jalur, upload CV ke Neon Object Storage,
 * mendeteksi pelamar berulang berbasis Email/NIK (< 100ms TR-D2-002 TR-08) via NeonDB,
 * menyimpan ke tabel d2_candidates, dan menyinkronkan ke d2_application_history (FR-D2-005).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const actionStartTime = Date.now();

  try {
    // 1. Rate Limiting Check (TR-D2-001 TR-07: max 10 requests / IP / minute)
    const forwardedFor = request.headers.get('x-forwarded-for');
    const realIp = request.headers.get('x-real-ip');
    const clientIp = (forwardedFor ? forwardedFor.split(',')[0].trim() : realIp) || '127.0.0.1';

    if (!checkRateLimit(clientIp, 10, 60 * 1000)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Batas pendaftaran tercapai (maksimal 10 pendaftaran per menit dari jaringan Anda). Silakan tunggu sejenak.',
          errors: {
            rateLimit: ['Rate limit exceeded (10 requests/minute).'],
          },
        },
        { status: 429 }
      );
    }

    // 2. Extract Data from Content-Type
    const contentType = request.headers.get('content-type') || '';
    let rawFullName = '';
    let rawGender = '';
    let rawNik = '';
    let rawEmail = '';
    let rawPhoneNumber = '';
    let rawSocialMedia = '';
    let rawPortfolioUrl = '';
    let rawSkills = '';
    let rawRegistrationWay = '';
    let rawJobId = '';
    let fileArrayBuffer: ArrayBuffer | null = null;
    let fileName = 'resume.pdf';
    let certArrayBuffer: ArrayBuffer | null = null;
    let certFileName = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      rawFullName = (formData.get('fullName') as string) || '';
      rawGender = (formData.get('gender') as string) || '';
      rawNik = (formData.get('nik') as string) || (formData.get('nikNumber') as string) || '';
      rawEmail = (formData.get('email') as string) || '';
      rawPhoneNumber = (formData.get('phoneNumber') as string) || (formData.get('phone') as string) || '';
      rawSocialMedia = (formData.get('socialMedia') as string) || (formData.get('social_media') as string) || '';
      rawPortfolioUrl = (formData.get('portfolioUrl') as string) || (formData.get('portfolio_url') as string) || (formData.get('portfolio') as string) || '';
      rawSkills = (formData.get('skills') as string) || (formData.get('skillDescription') as string) || '';
      rawRegistrationWay = (formData.get('registrationWay') as string) || '';
      rawJobId = (formData.get('jobId') as string) || '';

      const cvFile = formData.get('cvFile') as File | null;
      if (cvFile && typeof cvFile.arrayBuffer === 'function') {
        fileName = cvFile.name || 'resume.pdf';
        fileArrayBuffer = await cvFile.arrayBuffer();
      }

      const certFile = (formData.get('certificateFile') as File | null) || (formData.get('certificate') as File | null);
      if (certFile && typeof certFile.arrayBuffer === 'function' && certFile.size > 0) {
        certFileName = certFile.name || 'certificate.pdf';
        certArrayBuffer = await certFile.arrayBuffer();
      }
    } else if (contentType.includes('application/json')) {
      const json = await request.json();
      rawFullName = json.fullName || '';
      rawGender = json.gender || '';
      rawNik = json.nik || json.nikNumber || '';
      rawEmail = json.email || '';
      rawPhoneNumber = json.phoneNumber || json.phone || '';
      rawSocialMedia = json.socialMedia || json.social_media || '';
      rawPortfolioUrl = json.portfolioUrl || json.portfolio_url || json.portfolio || '';
      rawSkills = json.skills || json.skillDescription || '';
      rawRegistrationWay = json.registrationWay || '';
      rawJobId = json.jobId || '';

      // Dummy minimal PDF if testing via pure JSON
      const dummyPdfBytes = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xd0, 0xd4, 0xc5, 0xd8, 0x0a,
        0x31, 0x20, 0x30, 0x20, 0x6f, 0x62, 0x6a, 0x0a, 0x3c, 0x3c, 0x0a, 0x2f, 0x54, 0x79, 0x70,
        0x65, 0x20, 0x2f, 0x43, 0x61, 0x74, 0x61, 0x6c, 0x6f, 0x67, 0x0a, 0x3e, 0x3e, 0x0a, 0x65,
        0x6e, 0x64, 0x6f, 0x62, 0x6a, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46,
      ]);
      fileArrayBuffer = dummyPdfBytes.buffer;
    } else {
      return NextResponse.json(
        {
          success: false,
          message: 'Content-Type harus multipart/form-data atau application/json',
        },
        { status: 415 }
      );
    }

    // 3. Validations
    const errors: Record<string, string[]> = {};
    const fullName = sanitizeText(rawFullName);
    if (!fullName) {
      errors.fullName = ['Full Name must be filled!'];
    } else if (fullName.length < 2) {
      errors.fullName = ['Full name must be at least 2 characters!'];
    } else if (fullName.length > 100) {
      errors.fullName = ['Full name maximum 100 characters!'];
    } else if (!/^[a-zA-Z\s'’]+$/.test(fullName)) {
      errors.fullName = ['Invalid Format, must contain letters only'];
    }

    const gender = normalizeGender(rawGender);
    if (!rawGender.trim()) {
      errors.gender = ['Gender must be selected!'];
    } else if (!gender) {
      errors.gender = ['Gender must be Male or Female.'];
    }

    const email = sanitizeText(rawEmail).toLowerCase();
    if (!email) {
      errors.email = ['Email must be filled!'];
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = ['Invalid email format (example: name@domain.com).'];
    } else if (email.length > 255) {
      errors.email = ['Email maximum 255 characters!'];
    }

    // NIK validation (Mandatory, exactly 16 digits numerical)
    const nik = rawNik ? sanitizeText(rawNik).replace(/\D/g, '') : null;
    if (!rawNik || !rawNik.trim()) {
      errors.nik = ['NIK must be filled!'];
    } else if (!nik || nik.length !== 16) {
      errors.nik = ['NIK must be exactly 16 digits numerical.'];
    }

    // Phone Number validation (Must filled!)
    const phoneNumber = sanitizeText(rawPhoneNumber);
    if (!phoneNumber) {
      errors.phoneNumber = ['Phone Number must be filled!'];
    } else if (!/^[0-9+\s-]{8,20}$/.test(phoneNumber)) {
      errors.phoneNumber = ['Invalid phone number format.'];
    }

    // Social Media Username validation (Mandatory, max 6 accounts!)
    const socialMedia = sanitizeText(rawSocialMedia);
    const socialMediaCount = countSocialMediaEntries(socialMedia);
    if (!socialMedia) {
      errors.socialMedia = ['Social Media Username must be filled!'];
    } else if (socialMediaCount > MAX_SOCIAL_MEDIA_ACCOUNTS) {
      errors.socialMedia = [`Maximum ${MAX_SOCIAL_MEDIA_ACCOUNTS} social media accounts allowed (current: ${socialMediaCount}).`];
    }

    // Skill Portofolio Link validation (Mandatory!)
    const portfolioUrl = sanitizeText(rawPortfolioUrl);
    if (!portfolioUrl) {
      errors.portfolioUrl = ['Skill Portofolio Link must be filled!'];
    }

    // Skill Description validation (Must filled, max 20 words, max 25 chars/word, max 200 chars total!)
    const skills = sanitizeText(rawSkills);
    if (!skills) {
      errors.skills = ['Skill Description must be filled!'];
    } else {
      const words = skills.split(/\s+/).filter(Boolean);
      const wordCount = words.length;
      const hasOverlongWord = words.some((word) => word.length > MAX_SKILL_WORD_LENGTH);
      if (skills.length > MAX_SKILL_TOTAL_CHARS) {
        errors.skills = [`Skill description cannot exceed ${MAX_SKILL_TOTAL_CHARS} characters (current: ${skills.length} characters)!`];
      } else if (wordCount > MAX_SKILL_WORDS) {
        errors.skills = [`Skill description maximum ${MAX_SKILL_WORDS} words (current: ${wordCount} words)!`];
      } else if (hasOverlongWord) {
        errors.skills = [`Each word in skill description cannot exceed ${MAX_SKILL_WORD_LENGTH} characters!`];
      }
    }

    const dbRegistrationWay = normalizeRegistrationWay(rawRegistrationWay);

    // CV file validation (Required PDF, max 5 MB)
    if (!fileArrayBuffer || fileArrayBuffer.byteLength === 0) {
      errors.cvFile = ['Curriculum Vitae (PDF) must be uploaded!'];
    } else {
      const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
      if (fileArrayBuffer.byteLength > MAX_SIZE) {
        errors.cvFile = ['CV file size exceeds the 5 MB limit.'];
      }

      // Check PDF header signature '%PDF-'
      const headerBytes = new Uint8Array(fileArrayBuffer.slice(0, 5));
      const headerString = String.fromCharCode(...headerBytes);
      if (!headerString.startsWith('%PDF-')) {
        errors.cvFile = ['Uploaded CV file is not a valid PDF.'];
      }
    }

    // Certificate file validation (Optional PDF, max 5 MB)
    if (certArrayBuffer && certArrayBuffer.byteLength > 0) {
      const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
      if (certArrayBuffer.byteLength > MAX_SIZE) {
        errors.certificateFile = ['Certificate file size exceeds the 5 MB limit.'];
      }
      const certHeaderBytes = new Uint8Array(certArrayBuffer.slice(0, 5));
      const certHeaderString = String.fromCharCode(...certHeaderBytes);
      if (!certHeaderString.startsWith('%PDF-')) {
        errors.certificateFile = ['Uploaded certificate file must be a PDF.'];
      }
    }

    if (Object.keys(errors).length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data formulir tidak valid. Mohon periksa kembali kolom yang diisi.',
          errors,
        },
        { status: 400 }
      );
    }

    // 4. Resolve Active & Open Job ID from d1_job_positions + d2_job_openings
    const validJobId = await getActiveJobPostId(rawJobId || undefined);
    if (!validJobId) {
      return NextResponse.json(
        {
          success: false,
          message: rawJobId
            ? 'Lowongan yang dipilih sedang ditutup atau tidak tersedia untuk pendaftaran.'
            : 'Saat ini belum ada lowongan kerja yang dibuka untuk pendaftaran.',
          errors: {
            jobId: ['Selected job opening is closed or unavailable.'],
          },
        },
        { status: 400 }
      );
    }

    // 5. Upload Resume to Supabase Storage (TR-D2-001 TR-05, TR-06)
    const fileUuid = crypto.randomUUID();
    const storagePath = `resumes/${fileUuid}.pdf`;

    const uploadResult = await uploadApplicantCv(storagePath, fileArrayBuffer!, 'application/pdf');
    if (uploadResult.error) {
      console.error('[Squad D2 API] Storage upload error:', uploadResult.error);
      return NextResponse.json(
        {
          success: false,
          message: `Gagal mengunggah file resume ke storage: ${uploadResult.error.message}`,
        },
        { status: 500 }
      );
    }

    // 5.1 Upload Certificate to Supabase Storage bucket 'd2_certificates' (Optional)
    let certStoragePath: string | null = null;
    if (certArrayBuffer && certArrayBuffer.byteLength > 0) {
      const certUuid = crypto.randomUUID();
      const certPath = `certificates/${certUuid}.pdf`;
      const certUploadResult = await uploadApplicantCertificate(certPath, certArrayBuffer, 'application/pdf');
      if (certUploadResult.error) {
        console.warn('[Squad D2 API] Certificate upload warning:', certUploadResult.error);
      } else {
        certStoragePath = certUploadResult.data?.path || `d2_certificates/${certPath}`;
      }
    }

    // ==============================================================================
    // 5.5. Detect Repeat Applicant (FR-D2-005 FR-05.1 & TR-D2-002 TR-08 < 100ms)
    // Identity Matching: Email OR NIK match against NeonDB d2_candidates & d2_application_history
    // ==============================================================================
    const sql = getNeonSql();

    let totalPrior = 0;
    let maxCandidateRound = 0;
    let maxHistoryRound = 0;

    const lookupStart = Date.now();
    try {
      // Execute parallel lookups across d2_candidates and d2_application_history via NeonDB
      const [candRows, histRows] = await Promise.all([
        sql`
          SELECT id, job_id, application_count, status, stage, is_deleted, rejection_reason
          FROM d2_candidates
          WHERE (
            (${email || null}::text IS NOT NULL AND LOWER(email) = ${email})
            OR (${nik || null}::text IS NOT NULL AND nik = ${nik})
          )
        `.catch((err) => {
          console.warn('[Squad D2 Neon] Warning querying d2_candidates for repeat check:', err);
          return [];
        }),
        sql`
          SELECT id, application_round, status
          FROM d2_application_history
          WHERE is_deleted = false
            AND (
              (${email || null}::text IS NOT NULL AND LOWER(email) = ${email})
              OR (${nik || null}::text IS NOT NULL AND nik = ${nik})
            )
        `.catch((err) => {
          console.warn('[Squad D2 Neon] Warning querying d2_application_history for repeat check:', err);
          return [];
        }),
      ]);

      const lookupElapsed = Date.now() - lookupStart;
      if (lookupElapsed > 100) {
        console.warn(`[TR-D2-002 TR-08] Repeat applicant lookup took ${lookupElapsed}ms (target < 100ms)`);
      }

      if (Array.isArray(candRows) && candRows.length > 0) {
        const activeCandRows = candRows.filter(
          (r: any) =>
            r.is_deleted !== true &&
            r.stage !== 'deleted' &&
            r.status !== 'deleted' &&
            !String(r.rejection_reason || '').startsWith('__SOFT_DELETED__')
        );

        // Pencegahan Duplikasi: Jika pelamar masih aktif di posisi lowongan yang sama
        const duplicateActive = activeCandRows.find(
          (r: any) =>
            r.job_id === validJobId &&
            r.status !== 'rejected' &&
            r.status !== 'deleted'
        );
        if (duplicateActive) {
          return NextResponse.json(
            {
              success: false,
              message:
                'Anda sudah memiliki berkas lamaran aktif untuk posisi ini yang sedang dalam proses seleksi. Anda tidak perlu mengirimkan formulir ganda untuk posisi yang sama.',
              errors: {
                email: ['Lamaran Anda untuk posisi ini sudah terdaftar dan masih dalam proses peninjauan.'],
              },
            },
            { status: 409 }
          );
        }

        totalPrior += candRows.length;
        maxCandidateRound = candRows.reduce(
          (max: number, r: any) => Math.max(max, r.application_count || 1),
          0
        );
      }

      if (Array.isArray(histRows) && histRows.length > 0) {
        totalPrior += histRows.length;
        maxHistoryRound = histRows.reduce(
          (max: number, r: any) => Math.max(max, r.application_round || 1),
          0
        );
      }
    } catch (err) {
      console.warn('[Squad D2 API] Warning during repeat applicant check:', err);
    }

    // FR-D2-005 3.b.ii: Cumulative count: total prior records + 1 active = Pelamar ke-X
    const applicationCount = Math.max(totalPrior, maxCandidateRound, maxHistoryRound) + 1;
    const isRepeatApplicant = applicationCount >= 2;
    const repeatLabel = isRepeatApplicant ? `Pelamar ke-${applicationCount} Kali` : 'Kandidat Baru';

    // 6. Insert Candidate into NeonDB (d2_candidates)
    const insertResult = await insertCandidate({
      job_id: validJobId,
      full_name: fullName,
      gender: gender,
      nik: nik || null,
      email: email,
      phone_number: phoneNumber,
      social_media: socialMedia,
      portfolio_url: portfolioUrl,
      skills: skills,
      certificate_file_path: certStoragePath,
      registration_way: dbRegistrationWay,
      cv_file_path: uploadResult.data?.path || storagePath,
      stage: 'screening',
      status: 'applied',
      application_count: applicationCount,
    });

    if (insertResult.error) {
      console.error('[Squad D2 API] Candidate insert error:', insertResult.error);
      return NextResponse.json(
        {
          success: false,
          message: `Gagal menyimpan data kandidat: ${insertResult.error.message}`,
        },
        { status: 400 }
      );
    }

    // 6.5. Synchronize initial record to NeonDB d2_application_history (FR-D2-005 FR-05.6, TR-10 Read-Only)
    if (insertResult.data?.id) {
      try {
        const jobInfo = await getJobPostById(validJobId);
        const nowIso = new Date().toISOString();
        const assessmentNotes = `Gender: ${gender} | Skills: ${skills}${certStoragePath ? ` | Certificate: ${certStoragePath}` : ''}${socialMedia ? ` | SocialMedia: ${socialMedia}` : ''}${portfolioUrl ? ` | Portfolio: ${portfolioUrl}` : ''}`;

        await sql`
          INSERT INTO d2_application_history (
            candidate_id,
            email,
            nik,
            full_name,
            job_id,
            job_title,
            application_date,
            application_round,
            status,
            assessment_notes,
            is_read_only,
            is_deleted
          ) VALUES (
            ${insertResult.data.id},
            ${email},
            ${nik || null},
            ${fullName},
            ${validJobId},
            ${jobInfo?.title || 'Specialized Position'},
            ${nowIso},
            ${applicationCount},
            'applied',
            ${assessmentNotes},
            true,
            false
          )
        `;
      } catch (histInsertErr) {
        console.warn('[Squad D2 API] Warning: Failed to record into NeonDB d2_application_history:', histInsertErr);
      }
    }

    const elapsedTotal = Date.now() - actionStartTime;
    if (elapsedTotal > 500) {
      console.warn(`[TR-D2-002 TR-05] Registration execution took ${elapsedTotal}ms (target < 500ms)`);
    }

    const result = {
      success: true,
      message: isRepeatApplicant
        ? `Pendaftaran Anda berhasil dikirim! Sistem mengenali riwayat Anda sebagai ${repeatLabel}. Tim rekrutmen PT Andima Transportindo akan meninjau berkas Anda.`
        : 'Pendaftaran Anda berhasil dikirim! Tim rekrutmen PT Andima Transportindo akan segera meninjau berkas Anda.',
      candidateId: insertResult.data?.id,
      cvFilePath: uploadResult.data?.path,
      isRepeatApplicant,
      applicationCount,
      repeatLabel,
      timestamp: new Date().toISOString(),
    };

    return NextResponse.json(result, { status: 201 });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[Squad D2 API] Exception during candidate registration:', error);
    return NextResponse.json(
      {
        success: false,
        message: `Terjadi kendala sistem pada server: ${errorMsg}`,
      },
      { status: 500 }
    );
  }
}

