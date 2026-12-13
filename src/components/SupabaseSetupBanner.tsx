import { AlertTriangle, Database } from 'lucide-react'

export function SupabaseSetupBanner() {
  return (
    <div className="mx-auto my-8 max-w-2xl rounded-[26px] border border-amber-200 bg-amber-50 p-6 text-[#4a2b18] shadow-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
        <div className="space-y-3 text-sm">
          <h2 className="text-base font-bold text-[#4a2b18]">
            ยังไม่ได้เชื่อมต่อ Supabase (Supabase Configuration Required)
          </h2>
          <p className="leading-relaxed text-[#5c3a22]">
            กรุณาตั้งค่าโปรเจกต์ Supabase ของคุณก่อนใช้งานจริง โดยทำตามขั้นตอนต่อไปนี้:
          </p>
          <ol className="list-decimal space-y-1.5 pl-5 text-[#5c3a22]">
            <li>
              รันไฟล์ SQL migration{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                supabase/migrations/0001_initial_schema.sql
              </code>{' '}
              ใน Supabase SQL Editor
            </li>
            <li>
              คัดลอก{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                .env.example
              </code>{' '}
              เป็น{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                .env.local
              </code>
            </li>
            <li>
              ใส่ค่า{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                VITE_SUPABASE_URL
              </code>{' '}
              และ{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                VITE_SUPABASE_ANON_KEY
              </code>{' '}
              (ห้ามใช้ service_role key ใน frontend)
            </li>
            <li>รีสตาร์ตเซิร์ฟเวอร์พัฒนา (`npm run dev`)</li>
          </ol>
          <div className="flex items-center gap-2 pt-1 text-xs text-amber-800">
            <Database className="h-4 w-4" />
            <span>เปิดใช้ Email/Password Auth ใน Supabase Authentication ด้วยเพื่อให้ Admin เข้าสู่ระบบได้</span>
          </div>
        </div>
      </div>
    </div>
  )
}
