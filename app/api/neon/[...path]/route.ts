import { handleNeonRequest } from "@/lib/neon/handler";

// API pengganti Supabase (PostgREST + Auth + Storage) di atas database Neon.
// Dipanggil oleh supabase-js dari browser. Lihat lib/neon/handler.ts.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handle = (request: Request) => handleNeonRequest(request);

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE, handle as HEAD, handle as OPTIONS };
