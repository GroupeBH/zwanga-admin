import shared from "../styles/page.module.css";

/** Badge of a dossier or custody status, in the colours shared by every admin table. */
export const statusBadge = (status: string) =>
  `${shared.badge} ${
    ["completed", "ready", "returned"].includes(status)
      ? shared.badgeSuccess
      : ["rejected", "cancelled"].includes(status)
        ? shared.badgeDanger
        : ["submitted", "needs_info", "release_ready"].includes(status)
          ? shared.badgeWarning
          : ""
  }`;
