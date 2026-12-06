import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LedgerCore — Financial Engineering Lab',
  description:
    'Independent local financial engineering demonstration: double-entry accounting, ACID transactions, idempotency, reconciliation, and audit trails.',
};

const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('ledgercore-theme');
    var mode = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    var root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      {/* suppressHydrationWarning on body prevents false positives from browser extensions injecting attributes like cz-shortcut-listen */}
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--bg)] text-[var(--fg)] antialiased"
      >
        {children}
      </body>
    </html>
  );
}
