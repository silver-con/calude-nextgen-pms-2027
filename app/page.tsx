import { redirect } from "next/navigation";

// This page only redirects, so there is nothing to show instantly.
export const instant = false;

export default function Home() {
  redirect("/admin/staff");
}
