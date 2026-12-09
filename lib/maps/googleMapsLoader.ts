declare global {
  interface Window {
    __zwangaGoogleMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}
export const GOOGLE_MAP_ERROR_EVENT = "zwanga-google-map-error";
let pending: Promise<typeof google.maps> | null = null;
let authorizationError: string | null = null;

/** One Maps JavaScript load shared by both screens, including React Strict Mode. */
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Carte disponible dans le navigateur."));
  if (authorizationError) return Promise.reject(new Error(authorizationError));
  if (pending) return pending;
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key)
    return Promise.reject(
      new Error("Google Maps n’est pas encore configuré pour cet espace."),
    );
  pending = new Promise<typeof google.maps>((resolve, reject) => {
    const script = document.createElement("script");
    let complete = false;
    const timer = window.setTimeout(
      () =>
        fail(
          "Google Maps ne répond pas. Vérifiez votre connexion puis réessayez.",
        ),
      15000,
    );
    const fail = (message: string) => {
      window.dispatchEvent(
        new CustomEvent(GOOGLE_MAP_ERROR_EVENT, { detail: message }),
      );
      if (complete) return;
      complete = true;
      clearTimeout(timer);
      script.remove();
      pending = null;
      reject(new Error(message));
    };
    window.gm_authFailure = () => {
      authorizationError =
        "Google Maps a refusé l’accès à la carte. La clé doit autoriser ce site et Maps JavaScript API.";
      fail(authorizationError);
    };
    window.__zwangaGoogleMapsReady = () => {
      if (complete) return;
      complete = true;
      clearTimeout(timer);
      resolve(google.maps);
    };
    const params = new URLSearchParams({
      key,
      v: "weekly",
      loading: "async",
      callback: "__zwangaGoogleMapsReady",
      language: "fr",
      region: "CD",
      auth_referrer_policy: "origin",
    });
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.referrerPolicy = "origin";
    script.onerror = () =>
      fail(
        "Impossible de charger Google Maps. Vérifiez votre connexion puis réessayez.",
      );
    document.head.appendChild(script);
  });
  return pending;
}
