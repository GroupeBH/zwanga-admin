export const FIELD_ROLES = ["FIELD_AGENT", "FIELD_SUPERVISOR"];

export const ROLE_LABEL: Record<string, string> = {
  FIELD_AGENT: "Agent",
  FIELD_SUPERVISOR: "Superviseur",
  ORG_ADMIN: "Administrateur",
};

export const TEAM_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PROSPECT: { label: "En attente", tone: "warning" },
  SUSPENDED: { label: "Suspendue", tone: "danger" },
  CLOSED: { label: "Fermée", tone: "danger" },
};

export const teamStatus = (status: string) => TEAM_STATUS[status] ?? { label: status, tone: "warning" as const };

export const currentMonth = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa", year: "numeric", month: "2-digit" }).format(new Date());

export const shiftMonth = (period: string, delta: number) => {
  const [year, month] = period.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

export const monthLabel = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
};

export const formatNumber = (value: number) => new Intl.NumberFormat("fr-FR").format(value);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";

/** Un objectif valide est un entier entre 1 et 100 000 (regle du backend). */
export const parseGoal = (value: string) => {
  const goal = Number(value);
  return value.trim() !== "" && Number.isInteger(goal) && goal >= 1 && goal <= 100000 ? goal : null;
};
