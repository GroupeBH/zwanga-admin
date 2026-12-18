"use client";

import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { canAccessMarketing } from "@/lib/features/auth/adminRoles";
import { TripsLive } from "../TripsLive";

export default function MarketingTripsPage() {
  const { data } = useGetCurrentUserProfileQuery();
  if (!data || !canAccessMarketing(data.user.role) || data.user.passwordChangeRequired) return null;
  return <TripsLive />;
}
