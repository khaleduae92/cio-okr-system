import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CIO Focus Time line — Strategic System",
  description: "Portfolio timeline of delivery across the year",
};

export default function CioFocusLayout({ children }: { children: React.ReactNode }) {
  return children;
}
