import type { Metadata } from 'next';
import { Providers } from '../components/providers';
import './globals.css';
import '../components/ui.css';

// The page title depends on the interface language, so pages set it with PageTitle.
export const metadata: Metadata = {
  description: 'Your private remote job search workspace',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
