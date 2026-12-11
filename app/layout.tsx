import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MSME Explorer", template: "%s · MSME Explorer" },
  description: "Explore India’s registered micro, small and medium enterprises with official data from Data.gov.in.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <body>
      <script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.dataset.theme=localStorage.getItem('msme-theme')==='light'?'light':'dark'}catch{}" }} />
      <Shell>{children}</Shell>
    </body>
  </html>;
}
