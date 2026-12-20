import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NextGen PMS 2027",
  description: "Practice management for small clinics",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
