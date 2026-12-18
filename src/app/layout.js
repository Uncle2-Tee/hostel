import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: {
    default: "HostelSync — Smart Accommodation",
    template: "%s | HostelSync",
  },
  description:
    "Discover verified student accommodation, reserve a room or bed space, and manage your stay digitally.",
  keywords: ["hostel booking", "student accommodation", "Ghana hostel", "HostelSync"],
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <link rel="preconnect" href="https://images.unsplash.com" />
        {children}
      </body>
    </html>
  );
}
