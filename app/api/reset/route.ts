import { resetDemo } from '@/lib/store';

// 只接受 POST，而且要帶確認字串，避免誤觸或被網址預載觸發
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'reset-demo') return Response.json({ error: '需要確認' }, { status: 400 });
  try {
    await resetDemo();
    return Response.json({ ok: true });
  } catch (e) {
    console.error('[reset] error:', (e as Error)?.message);
    return Response.json({ error: '重置失敗，請稍後再試' }, { status: 500 });
  }
}
