"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import {
  useGetUserHistoryQuery,
  type UserHistoryKind,
  type UserHistoryRecord,
} from "@/lib/features/users/usersApi";
import type {
  AdminUserDetailsResponse,
  Booking,
  PaymentTransaction,
  Trip,
  TripRequest,
} from "@/lib/features/admin/types";
import { financeLabel } from "@/lib/features/finance/format";
import {
  BOOKING_PAYMENT_LABEL,
  BOOKING_STATUS_LABEL,
  TRIP_REQUEST_STATUS_LABEL,
  TRIP_STATUS_LABEL,
  formatAmount,
  formatDate,
  fullName,
  labelOf,
  statusTone,
  type Tone,
} from "@/lib/features/users/userLabels";

import shared from "../styles/page.module.css";
import styles from "./UserDetails.module.css";

type Stats = AdminUserDetailsResponse["stats"];

export const ACTIVITY_VIEWS: readonly {
  id: UserHistoryKind;
  label: string;
  stat: keyof Stats;
  description: string;
}[] = [
  {
    id: "trips",
    label: "Trajets publiés",
    stat: "trips",
    description: "Trajets que cette personne a proposés en tant que conducteur.",
  },
  {
    id: "bookings-passenger",
    label: "Réservations faites",
    stat: "bookingsAsPassenger",
    description: "Places que cette personne a réservées sur les trajets d’autres conducteurs.",
  },
  {
    id: "bookings-driver",
    label: "Réservations reçues",
    stat: "bookingsAsDriver",
    description: "Réservations faites par des passagers sur les trajets de cette personne.",
  },
  {
    id: "payments",
    label: "Paiements",
    stat: "payments",
    description: "Transactions d’argent liées à ce compte : réservations, abonnements, achats ou retraits de jetons.",
  },
  {
    id: "requests",
    label: "Demandes de trajet",
    stat: "tripRequests",
    description: "Trajets recherchés par cette personne ; les conducteurs y répondent par des offres.",
  },
];

export const isActivityView = (value: string): value is UserHistoryKind =>
  ACTIVITY_VIEWS.some((view) => view.id === value);

const TONE_CLASS: Record<Tone, string | undefined> = {
  success: shared.badgeSuccess,
  warning: shared.badgeWarning,
  danger: shared.badgeDanger,
  neutral: undefined,
};

export const ToneBadge = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={[shared.badge, TONE_CLASS[tone]].filter(Boolean).join(" ")}>{children}</span>
);

export const StatusBadge = ({ status, children }: { status?: string | null; children: ReactNode }) => (
  <ToneBadge tone={statusTone(status)}>{children}</ToneBadge>
);

const tripHref = (tripId?: string | null) =>
  tripId ? `/trips?fiche=${encodeURIComponent(tripId)}` : null;
const userHref = (userId?: string | null) =>
  userId ? `/users?fiche=${encodeURIComponent(userId)}` : null;

const MaybeLink = ({ href, children }: { href: string | null; children: ReactNode }) =>
  href ? (
    <Link href={href} className={shared.textLink}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );

export default function UserActivity({
  userId,
  stats,
  view,
  onViewChange,
}: {
  userId: string;
  stats: Stats;
  view: UserHistoryKind;
  onViewChange: (view: UserHistoryKind) => void;
}) {
  const current = ACTIVITY_VIEWS.find((item) => item.id === view) ?? ACTIVITY_VIEWS[0];
  return (
    <section className={shared.section} aria-labelledby="user-activity-title">
      <div className={styles.activityHeader}>
        <div>
          <h2 id="user-activity-title">{current.label}</h2>
          <p className={styles.sectionIntro}>{current.description}</p>
        </div>
      </div>
      <div className={styles.views} role="group" aria-label="Choisir l’historique à afficher">
        {ACTIVITY_VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.view}
            aria-pressed={item.id === current.id}
            onClick={() => onViewChange(item.id)}
          >
            {item.label}
            <span className={styles.viewCount}>{Number(stats[item.stat] ?? 0)}</span>
          </button>
        ))}
      </div>
      <HistorySection key={`${userId}:${current.id}`} userId={userId} kind={current.id}>
        {(rows) => <HistoryTable kind={current.id} rows={rows} />}
      </HistorySection>
    </section>
  );
}

function HistoryTable({ kind, rows }: { kind: UserHistoryKind; rows: UserHistoryRecord[] }) {
  switch (kind) {
    case "trips":
      return <TripsTable trips={rows as Trip[]} />;
    case "bookings-passenger":
      return <BookingsTable bookings={rows as Booking[]} side="passenger" />;
    case "bookings-driver":
      return <BookingsTable bookings={rows as Booking[]} side="driver" />;
    case "payments":
      return <PaymentsTable payments={rows as PaymentTransaction[]} />;
    case "requests":
      return <TripRequestsTable tripRequests={rows as TripRequest[]} />;
    default:
      return null;
  }
}

export function HistorySection({ userId, kind, children }: { userId: string; kind: UserHistoryKind; children: (rows: UserHistoryRecord[]) => ReactNode }) {
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const { currentData: page, isFetching, error, refetch } = useGetUserHistoryQuery({ userId, kind, before: cursors.at(-1) });
  const showPagination = Boolean(page?.nextCursor) || cursors.length > 1 || Boolean(error);
  return <>
    {page ? children(page.data) : (
      <p className={error ? shared.errorText : shared.emptyState} role="status">
        {error ? "Historique indisponible." : "Chargement de l’historique…"}
      </p>
    )}
    {showPagination && (
      <div className={shared.pagination} aria-label={`Pagination ${kind}`}>
        <span className={shared.paginationInfo}>{page ? `${page.total} au total · page ${cursors.length}` : ""}</span>
        <div className={shared.paginationButtons}>
          {error && <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching}>Réessayer</button>}
          <button type="button" className={shared.secondaryButton} disabled={isFetching || cursors.length === 1} onClick={() => setCursors(previous => previous.slice(0, -1))}>Précédent</button>
          <button type="button" className={shared.secondaryButton} disabled={isFetching || !page?.nextCursor || Boolean(error)} onClick={() => { if (page?.nextCursor) setCursors(previous => [...previous, page.nextCursor!]); }}>Suivant</button>
        </div>
      </div>
    )}
  </>;
}

function TableOrEmpty({ empty, message, children }: { empty: boolean; message: string; children: ReactNode }) {
  if (empty) return <p className={shared.emptyState}>{message}</p>;
  return (
    <div className={shared.tableWrapper}>
      <table className={shared.table}>{children}</table>
    </div>
  );
}

function TripsTable({ trips }: { trips: Trip[] }) {
  return (
    <TableOrEmpty empty={trips.length === 0} message="Cette personne n’a publié aucun trajet.">
      <thead>
        <tr>
          <th>Trajet</th>
          <th>Départ prévu</th>
          <th>Places libres</th>
          <th>Prix par place</th>
          <th>Statut</th>
        </tr>
      </thead>
      <tbody>
        {trips.map((trip) => (
          <tr key={trip.id}>
            <td>
              <MaybeLink href={tripHref(trip.id)}>
                {trip.departureLocation} → {trip.arrivalLocation}
              </MaybeLink>
            </td>
            <td>{formatDate(trip.departureDate)}</td>
            <td>
              {trip.availableSeats}
              {typeof trip.totalSeats === "number" ? ` sur ${trip.totalSeats}` : ""}
            </td>
            <td>{trip.isFree ? "Gratuit" : formatAmount(Number(trip.pricePerSeat))}</td>
            <td>
              <StatusBadge status={trip.status}>{labelOf(TRIP_STATUS_LABEL, trip.status)}</StatusBadge>
            </td>
          </tr>
        ))}
      </tbody>
    </TableOrEmpty>
  );
}

function BookingsTable({ bookings, side }: { bookings: Booking[]; side: "passenger" | "driver" }) {
  return (
    <TableOrEmpty
      empty={bookings.length === 0}
      message={side === "passenger" ? "Cette personne n’a fait aucune réservation." : "Aucune réservation reçue sur ses trajets."}
    >
      <thead>
        <tr>
          <th>Trajet</th>
          <th>{side === "passenger" ? "Conducteur" : "Passager"}</th>
          <th>Places</th>
          <th>Paiement</th>
          <th>Statut</th>
          <th>Réservé le</th>
        </tr>
      </thead>
      <tbody>
        {bookings.map((booking) => {
          const other = side === "passenger" ? booking.trip?.driver : booking.passenger;
          return (
            <tr key={booking.id}>
              <td>
                {booking.trip ? (
                  <MaybeLink href={tripHref(booking.tripId ?? booking.trip.id)}>
                    {booking.trip.departureLocation} → {booking.trip.arrivalLocation}
                  </MaybeLink>
                ) : (
                  "Trajet introuvable"
                )}
                {booking.trip?.departureDate ? (
                  <span className={styles.cellSub}>Départ : {formatDate(booking.trip.departureDate)}</span>
                ) : null}
              </td>
              <td>
                {other ? <MaybeLink href={userHref(other.id)}>{fullName(other)}</MaybeLink> : "—"}
              </td>
              <td>{booking.numberOfSeats}</td>
              <td>
                {labelOf(BOOKING_PAYMENT_LABEL, booking.paymentStatus ?? "not_required")}
                {booking.paymentAmount ? (
                  <span className={styles.cellSub}>{formatAmount(booking.paymentAmount, booking.paymentCurrency)}</span>
                ) : null}
              </td>
              <td>
                <StatusBadge status={booking.status}>{labelOf(BOOKING_STATUS_LABEL, booking.status)}</StatusBadge>
                {booking.rejectionReason ? <span className={styles.cellSub}>{booking.rejectionReason}</span> : null}
              </td>
              <td>{formatDate(booking.createdAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </TableOrEmpty>
  );
}

function PaymentsTable({ payments }: { payments: PaymentTransaction[] }) {
  return (
    <TableOrEmpty empty={payments.length === 0} message="Aucun paiement lié à ce compte.">
      <thead>
        <tr>
          <th>Objet</th>
          <th>Moyen</th>
          <th>Montant</th>
          <th>Statut</th>
          <th>Date</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((payment) => (
          <tr key={payment.id}>
            <td>
              <strong>{financeLabel(payment.purpose)}</strong>
              <span className={styles.cellSub}>
                Réf.{" "}
                <MaybeLink href={payment.reference ? `/payments?q=${encodeURIComponent(payment.reference)}` : null}>
                  {payment.reference || "—"}
                </MaybeLink>
              </span>
            </td>
            <td>{financeLabel(payment.method)}</td>
            <td>{formatAmount(payment.amount, payment.currency)}</td>
            <td>
              <StatusBadge status={payment.status}>{financeLabel(payment.status)}</StatusBadge>
            </td>
            <td>{formatDate(payment.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </TableOrEmpty>
  );
}

function TripRequestsTable({ tripRequests }: { tripRequests: TripRequest[] }) {
  return (
    <TableOrEmpty empty={tripRequests.length === 0} message="Cette personne n’a publié aucune demande de trajet.">
      <thead>
        <tr>
          <th>Trajet recherché</th>
          <th>Départ souhaité</th>
          <th>Places</th>
          <th>Prix max. par place</th>
          <th>Offres reçues</th>
          <th>Statut</th>
        </tr>
      </thead>
      <tbody>
        {tripRequests.map((request) => (
          <tr key={request.id}>
            <td>
              {request.departureLocation} → {request.arrivalLocation}
              {request.tripId ? (
                <span className={styles.cellSub}>
                  <MaybeLink href={tripHref(request.tripId)}>Voir le trajet créé</MaybeLink>
                </span>
              ) : null}
            </td>
            <td>
              Entre {formatDate(request.departureDateMin)}
              <span className={styles.cellSub}>et {formatDate(request.departureDateMax)}</span>
            </td>
            <td>{request.numberOfSeats}</td>
            <td>{request.maxPricePerSeat ? formatAmount(request.maxPricePerSeat) : "Non précisé"}</td>
            <td>{request.driverOffers?.length ?? 0}</td>
            <td>
              <StatusBadge status={request.status}>{labelOf(TRIP_REQUEST_STATUS_LABEL, request.status)}</StatusBadge>
            </td>
          </tr>
        ))}
      </tbody>
    </TableOrEmpty>
  );
}
