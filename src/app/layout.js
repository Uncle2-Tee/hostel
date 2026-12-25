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
    default: "Tripple Blessed Hostel — Smart Accommodation",
    template: "%s | Tripple Blessed Hostel",
  },
  description:
    "Discover verified student accommodation in Accra, reserve a room or bed space, and manage your stay digitally.",
  keywords: ["Accra hostel", "hostel booking", "student accommodation", "Tripple Blessed Hostel"],
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
    >
      <body className="min-h-full flex flex-col">
        <link rel="preconnect" href="https://images.unsplash.com" />
        {children}
      </body>
    </html>
  );
}
