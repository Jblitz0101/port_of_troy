import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import useApi from '../hooks/useApi';
import useAuth from '../hooks/useAuth';
import '../styles/booking.css';

const API = '/api/service-bookings';

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('Geen geldig API-antwoord. Controleer de backend.');
  }

  if (!response.ok) throw new Error(data?.message || 'Er ging iets mis.');

  return data;
}

export default function ServiceBooking() {
  const { id } = useParams();
  const auth = useAuth();
  const user = auth?.user;

  const { data, loading, error: loadError } = useApi('/api/bookings/services');

  const service = (data || []).find((item) => String(item.id) === String(id));
  const isRestaurant = service?.category === 'restaurant';
  const bookable = service && ['restaurant', 'butler'].includes(service.category);

  const [form, setForm] = useState({
    requested_date: '',
    requested_time: '',
    party_size: 2,
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    notes: '',
  });

  const [slots, setSlots] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));

  useEffect(() => {
    if (!user) return;

    setForm((previous) => ({
      ...previous,
      contact_name: previous.contact_name || user.full_name,
      contact_email: previous.contact_email || user.email,
    }));
  }, [user]);

  useEffect(() => {
    setSlots([]);

    if (!bookable || !form.requested_date) return;

    const controller = new AbortController();

    api(`${API}/slots?service=${id}&date=${form.requested_date}`, { signal: controller.signal })
      .then((list) => Array.isArray(list) && setSlots(list))
      .catch(() => {});

    return () => controller.abort();
  }, [bookable, id, form.requested_date]);

  const partySize = isRestaurant ? form.party_size : 1;

  const available = slots.filter((slot) => slot.remaining === null || slot.remaining >= partySize);

  useEffect(() => {
    if (form.requested_time && !available.some((slot) => slot.time === form.requested_time)) {
      setForm((previous) => ({ ...previous, requested_time: '' }));
    }
  }, [slots, partySize]);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError('');

    try {
      setResult(
        await api(API, {
          method: 'POST',
          body: JSON.stringify({ ...form, service_id: id, party_size: partySize }),
        })
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status">Service laden…</p>;

  if (loadError) return <p className="notice" role="alert">{loadError}</p>;

  if (!service) {
    return (
      <>
        <h1>Service niet gevonden</h1>
        <Link to="/services">Terug naar services</Link>
      </>
    );
  }

  if (!bookable) {
    return (
      <>
        <h1>{service.name}</h1>
        <p>Deze service kan niet online worden gereserveerd. Neem contact op met het park.</p>
        {service.contact_phone && <p>Telefoon: {service.contact_phone}</p>}
        <Link to="/services">Terug naar services</Link>
      </>
    );
  }

  if (result) {
    const confirmed = result.status === 'confirmed';

    return (
      <div className="bk">
        <section className="bk-card bk-done">
          <div className="bk-done-icon">{confirmed ? '✓' : '…'}</div>

          <h1 className="bk-title">{confirmed ? 'Reservering bevestigd' : 'Aanvraag ontvangen'}</h1>
          <p className="muted">Nummer: {result.service_reference}</p>

          <dl>
            <div className="bk-row"><span>Service</span><b>{result.service_name}</b></div>
            <div className="bk-row"><span>Park</span><b>{result.park_name}</b></div>
            <div className="bk-row"><span>Datum en tijd</span><b>{result.requested_date} om {result.requested_time}</b></div>
            {result.category === 'restaurant' && (
              <div className="bk-row"><span>Aantal personen</span><b>{result.party_size}</b></div>
            )}
          </dl>

          {!confirmed && (
            <p className="notice">
              Het park bevestigt je aanvraag zo snel mogelijk. Je ziet de status terug in Mijn account als
              je bent ingelogd.
            </p>
          )}

          <p>
            <Link className="bk-link" to="/services">Meer services</Link>
            {' · '}
            <Link className="bk-link" to="/account">Mijn account</Link>
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="bk" style={{ maxWidth: 680 }}>
      <p className="muted">
        <Link to="/services">Services</Link> / {service.name}
      </p>

      <h1 className="bk-title">{isRestaurant ? 'Tafel reserveren' : 'Butlerservice aanvragen'}</h1>
      <p className="bk-step">{service.name} · {service.park_name}</p>

      {error && <p className="notice" role="alert">{error}</p>}

      <form onSubmit={submit}>
        <section className="bk-card">
          <h2>Wanneer?</h2>

          <div className="bk-fields two">
            <label className="bk-field">
              <span className="bk-label">Datum</span>
              <input
                required
                type="date"
                min={todayIso()}
                value={form.requested_date}
                onChange={(e) => update('requested_date', e.target.value)}
              />
            </label>

            <label className="bk-field">
              <span className="bk-label">Tijd</span>
              <select
                required
                disabled={!form.requested_date}
                value={form.requested_time}
                onChange={(e) => update('requested_time', e.target.value)}
              >
                <option value="">
                  {form.requested_date ? 'Kies een tijd' : 'Kies eerst een datum'}
                </option>
                {available.map((slot) => (
                  <option key={slot.time} value={slot.time}>{slot.time}</option>
                ))}
              </select>
            </label>
          </div>

          {form.requested_date && slots.length > 0 && available.length === 0 && (
            <p className="notice">Er zijn op deze dag geen tijdsloten meer vrij voor {partySize} personen.</p>
          )}

          {isRestaurant && (
            <div className="bk-fields two">
              <div className="bk-field">
                <span className="bk-label" id="party-label">Aantal personen</span>
                <div className="bk-stepper" role="group" aria-labelledby="party-label">
                  <button
                    type="button"
                    disabled={form.party_size <= 1}
                    onClick={() => update('party_size', form.party_size - 1)}
                    aria-label="Minder personen"
                  >
                    −
                  </button>
                  <output aria-live="polite">{form.party_size}</output>
                  <button
                    type="button"
                    disabled={form.party_size >= 12}
                    onClick={() => update('party_size', form.party_size + 1)}
                    aria-label="Meer personen"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}

          <label className="bk-field" style={{ display: 'block', marginTop: 18 }}>
            <span className="bk-label">
              {isRestaurant ? 'Opmerking (allergieën, kinderstoel…)' : 'Waar kan je butler je mee helpen?'}
            </span>
            <textarea
              required={!isRestaurant}
              rows="3"
              maxLength={1000}
              value={form.notes}
              onChange={(e) => update('notes', e.target.value)}
            />
          </label>
        </section>

        <section className="bk-card">
          <h2>Contactgegevens</h2>

          <div className="bk-fields">
            <label className="bk-field">
              <span className="bk-label">Naam</span>
              <input
                required
                type="text"
                maxLength={150}
                autoComplete="name"
                value={form.contact_name}
                onChange={(e) => update('contact_name', e.target.value)}
              />
            </label>

            <label className="bk-field">
              <span className="bk-label">E-mailadres</span>
              <input
                required
                type="email"
                maxLength={254}
                autoComplete="email"
                value={form.contact_email}
                onChange={(e) => update('contact_email', e.target.value)}
              />
            </label>

            <label className="bk-field">
              <span className="bk-label">Telefoonnummer (optioneel)</span>
              <input
                type="tel"
                maxLength={30}
                autoComplete="tel"
                value={form.contact_phone}
                onChange={(e) => update('contact_phone', e.target.value)}
              />
            </label>
          </div>
        </section>

        <div className="bk-actions">
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Bezig…' : isRestaurant ? 'Tafel reserveren' : 'Aanvraag versturen'}
          </button>
          <Link className="bk-back" to="/services">Annuleren</Link>
        </div>
      </form>
    </div>
  );
}