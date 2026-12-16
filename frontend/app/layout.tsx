import type { Metadata } from "next";
import { Newsreader, Archivo, Geist_Mono } from "next/font/google";
import "./globals.css";
import Bar from "@/components/station/Bar";
import { Footer } from "@/components/site/Footer";
import { SITE_URL, SITE_NAME } from "@/lib/site";

// Archivo carries display and UI (wordmark, headings, nav, labels); Newsreader
// carries long-form reading and italic decks; Geist Mono stays for code.
// Exposed as CSS variables that globals.css maps into the Tailwind theme.
const serif = Newsreader({
  subsets: ["latin", "vietnamese"],
  style: ["normal", "italic"],
  weight: ["300", "400", "500"],
  variable: "--font-newsreader",
  display: "swap",
});

const sans = Archivo({
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-archivo",
  display: "swap",
});

const mono = Geist_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  // metadataBase turns every relative URL below (and in child pages) into an
  // absolute one on the canonical host, so OpenGraph/canonical links are valid.
  metadataBase: new URL(SITE_URL),
  // A title template: a child page returning `title: "Docker..."` renders as
  // "Docker... | AI Engineer Blog"; the home page uses `default`.
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "Blog kỹ thuật của một AI engineer: bài viết đi từ dự án thật về hệ thống, hạ tầng, machine learning và deep learning.",
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "vi_VN",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <div className="flex min-h-screen flex-col">
          <Bar />
          <div className="flex-1 min-w-0">{children}</div>
          <div className="site-end"><Footer /></div>
        </div>
      </body>
    </html>
  );
}
