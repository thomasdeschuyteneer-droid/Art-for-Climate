import { ShieldCheck, X } from 'lucide-react';

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyModal({ open, onClose }: PrivacyModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#363E49]/45 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-white border border-[#E5E5E5] rounded-t-2xl sm:rounded-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E5] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#DEE9EC] text-[#19706D] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
                Leuven 2030 · GDPR / AVG
              </p>
              <h2 id="privacy-modal-title" className="font-display text-2xl font-bold text-[#363E49] mt-0.5">
                Privacyverklaring kunstveiling
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluit privacyverklaring"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5D6C7B] hover:text-[#363E49] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm text-[#363E49] leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#19706D]">
              1. Welke persoonsgegevens verzamelen wij?
            </h3>
            <p className="text-[#5D6C7B]">
              Wanneer je je inschrijft om te bieden, verzamelen wij jouw voor- en achternaam, e-mailadres, telefoonnummer, adresgegevens (straat, postcode, gemeente en land) en een zelfgekozen 4-cijferige aanmeldcode. Optioneel kan je een bedrijfsnaam en btw-nummer opgeven voor facturatie. Daarnaast registreren wij het bedrag en tijdstip van jouw uitgebrachte biedingen.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#19706D]">
              2. Waarom en waar worden deze gegevens opgeslagen?
            </h3>
            <p className="text-[#5D6C7B]">
              Wij gebruiken jouw gegevens uitsluitend om de veiling correct te laten verlopen, winnaars te contacteren en een factuur of betalingsbewijs op te maken ten voordele van het Leuvens Klimaatfonds. Alle bieders- en biedgegevens worden opgeslagen in onze beveiligde PostgreSQL-database bij <strong>Supabase</strong> (afgeschermd met Row Level Security). Jouw 4-cijferige code wordt nooit leesbaar bewaard, maar enkel als een eenrichtings-cryptografische hash. De website zelf wordt gehost via <strong>Netlify</strong> (waarbij enkel standaard technische verbindingslogs verwerkt worden). Op jouw toestel bewaren wij in <span className="font-mono text-xs">localStorage</span> enkel je gekozen favorieten en een anonieme aanmeldtokensleutel zodat je vlot kan bieden.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#19706D]">
              3. Wie heeft toegang tot jouw gegevens?
            </h3>
            <p className="text-[#5D6C7B]">
              Alleen geauthenticeerde beheerders van <strong>Leuven Klimaatneutraal 2030 vzw (Leuven 2030)</strong> hebben toegang tot jouw contact- en facturatiegegevens en tot het volledige biedoverzicht. Andere bezoekers krijgen jouw e-mailadres, telefoonnummer of adres nooit te zien. Jouw gegevens worden nooit verkocht of doorgegeven aan derden voor commerciële doeleinden.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#19706D]">
              4. Hoe lang bewaren wij gegevens &amp; jouw rechten
            </h3>
            <p className="text-[#5D6C7B]">
              Gegevens van deelnemers zonder toegewezen kunstwerk worden na afloop en volledige afhandeling van de veiling gewist (ten laatste binnen 30 dagen). Voor kopers wordt enkel de wettelijk vereiste informatie (naam of bedrijf, adres en eventueel btw-nummer; zonder telefoonnummer) opgenomen op de PDF-factuur en conform de Belgische boekhoudwetgeving 7 jaar bewaard. Je hebt te allen tijde recht op inzage, verbetering of verwijdering via{' '}
              <a
                href="mailto:info@leuven2030.be"
                className="font-bold text-[#19706D] underline hover:text-[#1E5941]"
              >
                info@leuven2030.be
              </a>.
            </p>
          </section>
        </div>

        <div className="pt-2 border-t border-[#E5E5E5] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-6 py-2 rounded-[12px] bg-[#19706D] hover:bg-[#1E5941] text-white text-sm font-bold cursor-pointer"
          >
            Begrepen
          </button>
        </div>
      </div>
    </div>
  );
}
