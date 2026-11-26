import { redirect } from "next/navigation";

/* « Zwanga Services » est un intitulé de rubrique : son entrée par défaut est le suivi des crédits. */
export default function ZwangaServicesRoute() {
  redirect("/zwanga-services/credits");
}
