import type { Metadata } from "next";
import { TITLE_SUFFIX } from "@/lib/shop";
import { AdminApp } from "@/components/admin/admin-app";

export const metadata: Metadata = { title: `Owner Login — Sage Hill${TITLE_SUFFIX}` };

export default function AdminPage() {
  return <AdminApp />;
}
