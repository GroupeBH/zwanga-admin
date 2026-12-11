import Link from "next/link";
import { ClipboardList, Tags } from "lucide-react";
import s from "./services.module.css";

const TABS = [
  { key: "cases", href: "/pro-services", label: "Demandes", icon: ClipboardList },
  { key: "tariffs", href: "/pro-services/tariffs", label: "Documents et tarifs", icon: Tags },
] as const;

/** The two screens of the service: the requests to process, and the price list they rely on. */
export function ServicesTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className={s.tabsNav} aria-label="Démarches et documents">
      {TABS.map(({ key, href, label, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          className={key === active ? `${s.tabLink} ${s.tabLinkActive}` : s.tabLink}
          aria-current={key === active ? "page" : undefined}
        >
          <Icon size={15} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
