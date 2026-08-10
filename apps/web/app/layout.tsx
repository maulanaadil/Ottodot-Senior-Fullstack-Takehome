import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";

import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});

export const metadata: Metadata = {
  title: "Ottodot · Trial Booking",
  description: "Book a trial science or math class",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={geistSans.variable}>
        <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-3.5">
            <Link
              href="/"
              className="text-base font-bold text-indigo-600 dark:text-indigo-400"
            >
              Ottodot{" "}
              <span className="font-medium text-zinc-500 dark:text-zinc-400">
                Trial Booking
              </span>
            </Link>
            <nav className="flex gap-5 text-sm font-semibold text-zinc-500 dark:text-zinc-400">
              <Link
                className="hover:text-indigo-600 dark:hover:text-indigo-400"
                href="/"
              >
                Book a trial
              </Link>
              <Link
                className="hover:text-indigo-600 dark:hover:text-indigo-400"
                href="/admin"
              >
                Roster (admin)
              </Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
