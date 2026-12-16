import type { Metadata } from "next";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/archivo";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import Bar from "@/components/station/Bar";
import { Footer } from "@/components/site/Footer";
import { SITE_URL, SITE_NAME } from "@/lib/site";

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
    <html lang="vi">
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
