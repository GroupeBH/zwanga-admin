"use client";
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useDocumentPacksQuery, useProCatalogueQuery } from '@/lib/features/proServices/proServicesApi';
import { useGetCurrentUserProfileQuery } from '@/lib/features/profile/profileApi';
import { DocumentPacks } from '../DocumentPacks';
import { ServicesTabs } from '../ServicesTabs';
import { DocumentPriceCatalogue } from './DocumentPriceCatalogue';
import shared from '../../styles/page.module.css';
import s from '../services.module.css';

export default function DocumentTariffsPage() {
  const prices = useDocumentPacksQuery(undefined, { refetchOnMountOrArgChange: true });
  const catalogue = useProCatalogueQuery(undefined, { refetchOnMountOrArgChange: true });
  const profile = useGetCurrentUserProfileQuery();
  const [advanced, setAdvanced] = useState(false);
  const documents = catalogue.currentData?.find(item => item.code === 'documents')?.documentOptions ?? [];
  const editable = !profile.isError && profile.data?.user.role === 'super_admin';
  const fetching = prices.isFetching || catalogue.isFetching;
  const failed = prices.isError || catalogue.isError;
  return <div className={shared.page}>
    <section className={shared.section}>
      <div className={s.pageHead}>
        <div><h1>Documents et tarifs</h1><p className={s.muted}>Les prix individuels utilisés pour les estimations dans l’application.</p></div>
        <button type="button" className={`${s.button} ${s.secondary}`} disabled={fetching}
          onClick={() => { void prices.refetch(); void catalogue.refetch(); }}>
          <RefreshCw size={15} aria-hidden="true" />{fetching ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>
      <ServicesTabs active="tariffs" />
      {failed && <p role="alert" className={s.error}>Impossible de charger les tarifs à jour. Réessayez avec « Actualiser ».</p>}
      {(prices.isLoading || catalogue.isLoading) && <p role="status" className={s.empty}>Chargement des documents et des prix…</p>}
      {prices.currentData && catalogue.currentData && <DocumentPriceCatalogue data={prices.currentData} documents={documents}
        editable={editable} unavailable={!!(failed || fetching)} />}
    </section>
    {editable && <section className={shared.section}>
      <details className={s.fold} onToggle={event => setAdvanced(event.currentTarget.open)}>
        <summary>Paramètres avancés · conversion, financement et modification groupée</summary>
        {advanced && <DocumentPacks editable={editable} documentOptions={documents} />}
      </details>
    </section>}
  </div>;
}
