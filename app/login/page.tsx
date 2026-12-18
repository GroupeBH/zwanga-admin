"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { useLoginWithPhoneMutation } from "@/lib/features/auth/authApi";
import { consumePasswordChangeNotice } from "@/lib/features/auth/passwordChange";
import { baseApi } from "@/lib/features/api/baseApi";
import { setAuthenticated } from "@/lib/features/auth/authSlice";
import { backOfficeHome, isBackOfficeRole } from "@/lib/features/auth/adminRoles";
import { useAppDispatch } from "@/lib/hooks";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { beginNavigation } from "@/app/components/navigation/NavigationLoader";
import { clearAuthTokens, setAuthTokens } from "@/lib/utils/cookies";

import styles from "./login.module.css";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_PUBLIC_URL || "http://localhost:5200/api/v1";

export default function LoginPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [login, { isLoading }] = useLoginWithPhoneMutation();
  const [passwordChanged, setPasswordChanged] = useState(false);

  useEffect(() => {
    if (consumePasswordChangeNotice()) setPasswordChanged(true);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordChanged(false);
    setError(null);

    try {
      const payload = { phone: phone.trim(), password: password.trim() };

      const response = await login(payload).unwrap();
      const profileResponse = await fetch(`${API_BASE_URL}/users/me`, {
        headers: {
          Authorization: `Bearer ${response.accessToken}`,
        },
      });
      const profilePayload = await profileResponse.json().catch(() => null);

      if (!profileResponse.ok) {
        throw {
          status: profileResponse.status,
          data: profilePayload,
          error: profileResponse.statusText,
        };
      }

      if (!isBackOfficeRole(profilePayload?.user?.role)) {
        clearAuthTokens();
        dispatch(setAuthenticated(false));
        setError("Ce compte n'a pas acces a l'interface admin.");
        return;
      }

      dispatch(baseApi.util.resetApiState());
      setAuthTokens(response.accessToken, response.refreshToken);
      dispatch(setAuthenticated(true));
      const destination = response.passwordChangeRequired || profilePayload.user.passwordChangeRequired ? "/settings" : backOfficeHome(profilePayload.user.role);
      beginNavigation(destination);
      router.push(destination);
    } catch (err) {
      clearAuthTokens();
      dispatch(setAuthenticated(false));
      setError(getApiErrorMessage(err, "Authentification impossible. Verifiez vos identifiants."));
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <span>ZWANGA · Espace partenaires</span>
        <h1>Accès réservé</h1>
        <p>Interface réservée aux partenaires et administrateurs du système Zwanga.</p>

        {passwordChanged && (
          <p className={styles.success} role="status">
            Mot de passe modifié. Reconnectez-vous avec votre nouveau mot de passe.
          </p>
        )}

        <form className={styles.form} onSubmit={handleSubmit}>
          <input
            type="tel"
            placeholder="+243 000 000 000"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            required
          />

          <div className={styles.passwordField}>
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Mot de passe administrateur"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={4}
              maxLength={128}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>

          {error ? <p className={styles.error}>{error}</p> : null}
          <button type="submit" disabled={isLoading}>
            {isLoading ? "Connexion..." : "Se connecter"}
          </button>
        </form>

        <small>
          Accès sur invitation uniquement. Pour obtenir un compte, contactez votre administrateur Zwanga.
        </small>
      </div>
    </div>
  );
}
