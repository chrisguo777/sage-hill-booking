import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { DemoBanner } from "@/components/demo-banner";
import { DEMO_MODE } from "@/lib/shop";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });

export const metadata: Metadata = {
  title: DEMO_MODE ? "Sage Hill Village Barber Shop — Book Online (Demo)" : "Sage Hill Village Barber Shop — Book Online",
  description: DEMO_MODE
    ? "Independent prototype of an online booking page for Sage Hill Village Barber Shop, Atlanta. Not an official booking system."
    : "Book a haircut online at Sage Hill Village Barber Shop, 1799 Briarcliff Rd NE, Atlanta.",
  // Kept out of search engines in both modes for now; allowing indexing is the owner's call.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#23201d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <DemoBanner />
        {children}
      </body>
    </html>
  );
}
