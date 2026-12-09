"use client";
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import RequestsPanel from '../terrain-agents/RequestsPanel';
import shared from '../styles/page.module.css';
function Inbox() {
  const requestId=useSearchParams().get('demande') ?? undefined;
  const valid=!requestId || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId);
  return <div className={shared.page}><header><h1>Demandes des agents</h1><p className={shared.mutedText}>Réclamations de filleuls et corrections de carte, toutes équipes confondues.</p></header>{valid ? <RequestsPanel key={requestId ?? 'all'} requestId={requestId} /> : <p role="alert">Cette demande est introuvable.</p>}</div>;
}
export default function Page() { return <Suspense fallback={<p>Chargement des demandes…</p>}><Inbox /></Suspense>; }
