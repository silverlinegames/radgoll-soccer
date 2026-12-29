import { Barlow_Condensed, Inter } from 'next/font/google';
import './globals.css';

const barlow = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700', '800', '900'],
  style: ['normal', 'italic'],
  variable: '--font-barlow',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800', '900'],
  variable: '--font-inter',
});

export const metadata = {
  title: 'Ragdoll Soccer 3D',
  description: 'Estadio Fútbol 8 con físicas ragdoll, modelo 3D animado, controles FIFA y control de consola.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" className={`${barlow.variable} ${inter.variable}`}>
      <body className="antialiased overflow-hidden bg-slate-950 font-sans">
        {children}
      </body>
    </html>
  );
}
