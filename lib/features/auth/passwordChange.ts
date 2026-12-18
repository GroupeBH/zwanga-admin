import { clearAuthTokens } from "@/lib/utils/cookies";

const NOTICE_KEY = "zwanga.admin.passwordChanged";

// Le DTO NestJS retire les espaces aux extrémités. Le vérificateur bcrypt
// compare au plus les 72 premiers octets UTF-8, y compris pour les accents.
export function sameAdminPassword(current: string, next: string) {
  const encoder = new TextEncoder();
  const prefix = (value: string) => encoder.encode(value.trim()).subarray(0, 72);
  const a = prefix(current);
  const b = prefix(next);
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

export function finishPasswordChange() {
  // L'API a révoqué les deux jetons. Repartir avec un cache vide sans
  // tenter de relire /users/me ni de renouveler la session révoquée.
  clearAuthTokens();
  try {
    window.sessionStorage.setItem(NOTICE_KEY, "1");
  } catch {
    // La reconnexion reste possible si le stockage de l'onglet est bloqué.
  }
  window.location.replace("/login");
}

export function consumePasswordChangeNotice() {
  try {
    const changed = window.sessionStorage.getItem(NOTICE_KEY) === "1";
    window.sessionStorage.removeItem(NOTICE_KEY);
    return changed;
  } catch {
    return false;
  }
}
