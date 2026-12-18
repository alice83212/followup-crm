import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '大利 CRM 小幫手',
  description: '把 Google Meet 逐字稿變成會議重點、待辦和跟進信的業務小幫手（Claude Agent SDK）',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body>{children}</body>
    </html>
  );
}
