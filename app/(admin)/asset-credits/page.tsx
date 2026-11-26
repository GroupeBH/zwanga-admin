import { redirect } from "next/navigation";

/* Ancienne adresse du crédit matériel : la rubrique vit désormais dans Zwanga Services. */
export default function AssetCreditsRoute() {
  redirect("/zwanga-services/equipements");
}
