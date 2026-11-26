import { redirect } from "next/navigation";

/* Les financements, demandes et la supervision comptable de Zwanga Pro sont
   regroupés dans Zwanga Services → Gestion du crédit. Le catalogue garde son
   adresse (/zwanga-pro/catalogue). */
export default function ZwangaProRoute() {
  redirect("/zwanga-services/credits");
}
