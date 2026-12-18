export type Line = { t: string; who: string; text: string };
export type Need = { label: string; value: string; pending: boolean };
export type Analysis = {
  points: { who?: string; text: string }[];
  promise: string;
  stage_text: string;
  stage_note: string;
  needs: Need[];
  need_summary: string;
  email: { to: string; subject: string; body: string };
};
export type Client = {
  id: string; name: string; contact: string; who: string; sub: string | null; topic: string | null;
  stage: number; amount: number; amount_label: string | null; next_step: string | null;
  due_date: string | null; summary: string | null; sort: number;
  profile: ClientProfile | null;
};
export type ClientProfile = {
  company: string; contact_name: string; title: string; phone: string; email: string;
  type: string; owner: string; note: string;
};
export type Meeting = {
  id: string; client_id: string; date_label: string | null; title: string; started_at: string | null;
  duration_min: number | null; source: string; transcript: Line[]; analysis: Analysis | null;
  past_points: string[] | null; sort: number;
};
export type Todo = {
  id: string; meeting_id: string; client_id: string; due_label: string | null; owner: 'me' | 'client';
  text: string; done: boolean; in_calendar: boolean; reminder: string | null; sort: number;
};
export const STAGES = ['潛在客戶開發', '資格確認', '提案／報價', '合約協商', '成交'];
