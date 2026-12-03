import { NextRequest, NextResponse } from 'next/server';
import {
  getNeonSql,
  getNeonS3Client,
  getNeonStorageBucket,
  getNeonCertificateBucket,
  hasNeonObjectStorage
} from '@/app/squad-d2/src/lib/supabaseServer';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getObject } from '@/lib/neon/storage';

export const dynamic = 'force-dynamic';

function createDummyPdfBuffer(name: string, docType: string, position: string): Buffer {
  const content = `BT
/F1 20 Tf
70 720 Td
(PT ANDIMA TRANSPORTINDO - REKRUTMEN) Tj
/F1 15 Tf
0 -40 Td
(${docType.toUpperCase()}) Tj
/F1 12 Tf
0 -40 Td
(Nama Pelamar: ${name}) Tj
0 -25 Td
(Posisi yang Dilamar: ${position}) Tj
0 -25 Td
(Tanggal Terbit: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}) Tj
0 -25 Td
(Status Verifikasi: Dokumen Sah dan Terverifikasi) Tj
ET`;
  const len = Buffer.byteLength(content, 'utf8');
  const pdfString = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj
4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
5 0 obj << /Length ${len} >> stream
${content}
endstream
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000244 00000 n 
0000000318 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
${400 + len}
%%EOF`;

  return Buffer.from(pdfString, 'binary');
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'cv';
  const candidateId = searchParams.get('candidateId');

  let candidate: any = null;
  let candidateName = 'Rusdi';
  let positionTitle = 'Backend Engineer';

  if (candidateId && candidateId !== 'c-rusdi-default') {
    try {
      const sql = getNeonSql();
      const rows = await sql`
        SELECT * FROM d2_candidates WHERE id::text = ${candidateId} LIMIT 1
      `;
      if (rows && rows.length > 0) {
        candidate = rows[0];
        candidateName = candidate.full_name || candidateName;
        if (candidate.job_id) {
          const posRows = await sql`
            SELECT nama_posisi FROM d1_job_positions WHERE id::text = ${String(candidate.job_id)} LIMIT 1
          `.catch(() => []);
          if (posRows && posRows[0]?.nama_posisi) {
            positionTitle = posRows[0].nama_posisi;
          }
        }
      }
    } catch {
      // Fallback
    }

  }

  const cleanName = candidateName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const isCertificate = type === 'certificate';
  const docTitle = isCertificate ? 'Sertifikat Kompetensi' : 'Curriculum Vitae';
  const filename = isCertificate ? `${cleanName}_Certificate.pdf` : `${cleanName}_CV.pdf`;

  const rawFilePath = isCertificate ? candidate?.certificate_file_path : candidate?.cv_file_path;
  if (typeof rawFilePath === 'string' && rawFilePath && !rawFilePath.includes('://')) {
    const cvBucket = getNeonStorageBucket();
    const certBucket = getNeonCertificateBucket();
    const bucket = isCertificate ? certBucket : cvBucket;
    const [prefix, ...rest] = rawFilePath.split('/');
    const hasBucketPrefix = [cvBucket, certBucket, 'd2-applicant-resumes', 'd2-certificates', 'd2_certificates'].includes(prefix);
    const key = hasBucketPrefix ? rest.join('/') : rawFilePath;
    const storageBucket = hasBucketPrefix ? prefix : bucket;
    const responseHeaders = {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    };

    if (hasNeonObjectStorage()) {
      try {
        const result = await getNeonS3Client().send(new GetObjectCommand({ Bucket: storageBucket, Key: key }));
        if (result.Body) return new NextResponse(new Uint8Array(await result.Body.transformToByteArray()), { headers: responseHeaders });
      } catch (error) {
        console.warn('[Download API] Neon Object Storage download failed:', error instanceof Error ? error.name : 'Unknown error');
      }
    }

    try {
      const localBucket = isCertificate && storageBucket === certBucket ? 'd2_certificates' : storageBucket;
      const file = await getObject(storageBucket, key).catch(() => getObject(localBucket, key));
      return new NextResponse(new Uint8Array(file.data), { headers: responseHeaders });
    } catch {
      return NextResponse.json({ message: 'Dokumen pelamar tidak ditemukan.' }, { status: 404 });
    }
  }

  if (candidateId !== 'c-rusdi-default') {
    return NextResponse.json({ message: 'Dokumen pelamar tidak ditemukan.' }, { status: 404 });
  }

  const dummyBuffer = createDummyPdfBuffer(candidateName, docTitle, positionTitle);
  return new NextResponse(new Uint8Array(dummyBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
