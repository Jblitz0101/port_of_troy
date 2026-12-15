import { useEffect, useState } from 'react';
import {
  Link,
  useSearchParams,
} from 'react-router-dom';

import { money } from '../utils/format';

export default function Booking() {
  const [params] = useSearchParams();

  const [accommodations, setAccommodations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [unavailable, setUnavailable] = useState([]);

  const [form, setForm] = useState(() => ({
    accommodation_id: params.get('accommodation') || '',
    arrival_date: params.get('arrival') || '',
    departure_date: params.get('departure') || '',
    adults: Math.max(
      1,
      Math.min(
        100,
        Number.parseInt(params.get('guests'), 10) || 1
      )
    ),
    children: 0,
    infants: 0,
    contact_first_name: '',
    contact_last_name: '',
    contact_email: '',
    contact_phone: '',
  }));

  function update(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          '/api/bookings/accommodations',
          { signal: controller.signal }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message ||
              'Accommodaties ophalen mislukt.'
          );
        }

        if (!Array.isArray(result)) {
          throw new Error('Ongeldig API-antwoord.');
        }

        if (!controller.signal.aborted) {
          setAccommodations(result);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(
            'Accommodaties konden niet worden geladen. ' +
              'Controleer de backend en probeer opnieuw.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, []);

  useEffect(() => {
  const { arrival_date, departure_date } = form;

  if (!arrival_date || !departure_date || departure_date <= arrival_date) {
    setUnavailable([]);
    return;
  }

  const controller = new AbortController();

  fetch(
    `/api/bookings/unavailable?arrival=${arrival_date}&departure=${departure_date}`,
    { signal: controller.signal }
  )
    .then((r) => r.json())
    .then((ids) => {
      if (!Array.isArray(ids)) return;
      setUnavailable(ids);
      // geselecteerde accommodatie ineens bezet? leegmaken
      setForm((prev) =>
        ids.includes(String(prev.accommodation_id))
          ? { ...prev, accommodation_id: '' }
          : prev
      );
    })
    .catch(() => {});

  return () => controller.abort();
}, [form.arrival_date, form.departure_date]);

  async function submit(event) {
    event.preventDefault();

    if (saving) return;

    setError('');

    if (
      !window.confirm(
        'Deze reservering opslaan? ' +
          'Er vindt nog geen betaling plaats.'
      )
    ) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(form),
      });

      let result;

      try {
        result = await response.json();
      } catch {
        throw new Error(
          'Geen geldig API-antwoord. Controleer de backend.'
        );
      }

      if (!response.ok) {
        throw new Error(
          result.message ||
            'Reservering opslaan mislukt.'
        );
      }

      setBooking(result);
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  if (booking) {
    return (
      <section className="panel">
        <h1>Reservering opgeslagen</h1>

        <p>
          Boekingsnummer: {booking.booking_reference}
        </p>

        <p>
          Verblijf: {booking.arrival_date} tot{' '}
          {booking.departure_date}
        </p>

        <p>Totaal: {money(booking.total_amount)}</p>

        <p>
          Status: {booking.status}. Je reservering is
          opgeslagen, maar nog niet betaald of bevestigd.
        </p>

        <Link to="/">Terug naar de homepage</Link>
      </section>
    );
  }

  return (
    <section className="panel">
      <h1>Verblijf reserveren</h1>

      <p className="notice">
        Ontwikkelversie: deze reservering wordt echt
        opgeslagen. Er vindt geen betaling plaats.
        Gebruik fictieve contactgegevens tijdens het testen.
      </p>

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status">Accommodaties laden…</p>
      ) : accommodations.length === 0 ? (
        <p>
          Geen accommodaties geladen. Controleer of er
          actieve parken en accommodaties in de database
          staan.
        </p>
      ) : (
        <form onSubmit={submit}>
          <fieldset disabled={saving}>
            <legend>Verblijf en contactgegevens</legend>

            <label>
              Accommodatie
              <select
                required
                value={form.accommodation_id}
                onChange={(event) =>
                  update(
                    'accommodation_id',
                    event.target.value
                  )
                }
              >
                <option value="">
                  Kies een accommodatie
                </option>

                {accommodations.map((item) => {
                const taken = unavailable.includes(String(item.id));
                return (
                  <option key={item.id} value={item.id} disabled={taken}>
                    {item.park_name} — {item.name} — unit {item.unit_number} — max.{' '}
                    {item.max_guests} personen — basisprijs {money(item.base_price_per_night)}/nacht
                    {taken ? ' — BEZET' : ''}
                  </option>
                );
              })}
              </select>
            </label>

            <p>
              De definitieve prijs wordt bij het opslaan
              berekend. Seizoensprijzen kunnen afwijken van
              de basisprijs. Extra’s en huisdieren zijn in
              deze versie niet inbegrepen.
            </p>

            <div className="grid two">
              <label>
                Aankomst
                <input
                  required
                  type="date"
                  value={form.arrival_date}
                  onChange={(event) =>
                    update(
                      'arrival_date',
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Vertrek
                <input
                  required
                  type="date"
                  min={form.arrival_date || undefined}
                  value={form.departure_date}
                  onChange={(event) =>
                    update(
                      'departure_date',
                      event.target.value
                    )
                  }
                />
              </label>
            </div>

            <div className="grid three">
              {[
                ['adults', 'Volwassenen', 1],
                ['children', 'Kinderen', 0],
                ['infants', 'Baby’s', 0],
              ].map(([field, label, minimum]) => (
                <label key={field}>
                  {label}
                  <input
                    required
                    type="number"
                    min={minimum}
                    max="100"
                    step="1"
                    value={form[field]}
                    onChange={(event) =>
                      update(
                        field,
                        event.target.value === ''
                          ? ''
                          : Number(event.target.value)
                      )
                    }
                  />
                </label>
              ))}
            </div>

            <div className="grid two">
              <label>
                Voornaam
                <input
                  required
                  maxLength={100}
                  autoComplete="given-name"
                  value={form.contact_first_name}
                  onChange={(event) =>
                    update(
                      'contact_first_name',
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Achternaam
                <input
                  required
                  maxLength={100}
                  autoComplete="family-name"
                  value={form.contact_last_name}
                  onChange={(event) =>
                    update(
                      'contact_last_name',
                      event.target.value
                    )
                  }
                />
              </label>
            </div>

            <label>
              E-mailadres
              <input
                required
                type="email"
                maxLength={254}
                autoComplete="email"
                value={form.contact_email}
                onChange={(event) =>
                  update(
                    'contact_email',
                    event.target.value
                  )
                }
              />
            </label>

            <label>
              Telefoonnummer
              <input
                type="tel"
                maxLength={30}
                autoComplete="tel"
                value={form.contact_phone}
                onChange={(event) =>
                  update(
                    'contact_phone',
                    event.target.value
                  )
                }
              />
            </label>

            <button
              className="button"
              type="submit"
            >
              {saving
                ? 'Opslaan…'
                : 'Reservering opslaan'}
            </button>
          </fieldset>
        </form>
      )}
    </section>
  );
}