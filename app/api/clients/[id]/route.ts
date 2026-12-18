import { updateClient } from '@/lib/store';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const patch: Record<string, unknown> = {};
  if (typeof body.stage === 'number' && body.stage >= 0 && body.stage <= 4) patch.stage = body.stage;
  if (typeof body.next_step === 'string') patch.next_step = body.next_step.slice(0, 200);
  if (typeof body.due_date === 'string' || body.due_date === null) patch.due_date = body.due_date;
  if (body.profile && typeof body.profile === 'object') {
    const keys = ['company', 'contact_name', 'title', 'phone', 'email', 'type', 'owner', 'note'];
    patch.profile = Object.fromEntries(keys.map((k) => [k, String(body.profile[k] ?? '').slice(0, k === 'note' ? 300 : 100)]));
  }
  try { return Response.json(await updateClient(id, patch)); }
  catch (e) { return Response.json({ error: String((e as Error).message) }, { status: 500 }); }
}
