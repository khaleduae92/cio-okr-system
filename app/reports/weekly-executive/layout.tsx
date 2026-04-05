import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "CIO Huddle Report",
};

export default function CioHuddleReportLayout({ children }: { children: ReactNode }) {
  return children;
}
