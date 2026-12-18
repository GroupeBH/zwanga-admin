"use client";

import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { canAccessMarketing } from "@/lib/features/auth/adminRoles";
import { ReportsHub } from "../ReportsHub";

export default function MarketingReportsPage() {
  const { data } = useGetCurrentUserProfileQuery();
  if (!data || !canAccessMarketing(data.user.role) || data.user.passwordChangeRequired) return null;
  return <ReportsHub />;
}
