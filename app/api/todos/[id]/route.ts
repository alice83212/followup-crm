import { updateTodo } from '@/lib/store';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const patch: Record<string, unknown> = {};
  for (const k of ['done', 'in_calendar'] as const) if (typeof body[k] === 'boolean') patch[k] = body[k];
  if (typeof body.reminder === 'string') patch.reminder = body.reminder.slice(0, 40);
  try { return Response.json(await updateTodo(id, patch)); }
  catch (e) { return Response.json({ error: String((e as Error).message) }, { status: 500 }); }
}
