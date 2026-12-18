import { canAccessMarketing } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { segments, type Target, type Segment } from "@/lib/features/marketing/marketing";
import { useMarketingSegmentsQuery, useMarketingZonesQuery } from "@/lib/features/marketing/marketingApi";
import s from "./marketing.module.css";

export function TargetFields({
  value,
  change,
  disabled,
}: {
  value: Target;
  change: (next: Target) => void;
  disabled?: boolean;
}) {
  const options = useMarketingSegmentsQuery();
  const zones = useMarketingZonesQuery({});
  const ids = options.currentData?.segments.filter((k) => Object.hasOwn(segments, k)) ?? [];
  const areas = zones.currentData?.items ?? [];
  return (
    <div className={s.target}>
      <label>
        Segment
        <select
          disabled={disabled || options.isFetching}
          value={value.segment ?? "all"}
          onChange={(e) =>
            change({ segment: e.target.value === "all" ? undefined : (e.target.value as Segment) })
          }
        >
          <option value="all">Tous les comptes</option>
          {value.segment && value.segment !== "all" && !ids.includes(value.segment) && (
            <option value={value.segment}>{segments[value.segment] ?? "Segment indisponible"}</option>
          )}
          {ids
            .filter((id) => id !== "all")
            .map((id) => (
              <option key={id} value={id}>
                {segments[id]}
              </option>
            ))}
        </select>
      </label>
      <label>
        Zone de départ
        <select
          value={value.zoneId ?? ""}
          disabled={disabled || zones.isFetching}
          onChange={(e) => change({ zoneId: e.target.value || undefined })}
        >
          <option value="">Toutes les zones</option>
          {value.zoneId && !areas.some((z) => z.id === value.zoneId) && (
            <option value={value.zoneId}>Zone indisponible</option>
          )}
          {areas.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>
      </label>
      <small>La zone se base sur les départs des 90 derniers jours.</small>
      {(options.error || zones.error) && (
        <p role="alert">
          Certains filtres sont indisponibles.{" "}
          <button
            type="button"
            className={s.button}
            onClick={() => {
              void options.refetch();
              void zones.refetch();
            }}
          >
            Réessayer
          </button>
        </p>
      )}
    </div>
  );
}
export function TargetLabel({ target }: { target: Target }) {
  const { data: profile } = useGetCurrentUserProfileQuery();
  const zones = useMarketingZonesQuery({}, { skip: !target.zoneId || !canAccessMarketing(profile?.user.role) });
  return (
    <>
      {target.segment && <> · {segments[target.segment] ?? "Segment indisponible"}</>}
      {target.zoneId && (
        <> · {zones.data?.items.find((z) => z.id === target.zoneId)?.name ?? "Zone sélectionnée"}</>
      )}
    </>
  );
}
