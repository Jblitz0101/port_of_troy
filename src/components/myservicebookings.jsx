import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const STATUS = {
  pending: 'In afwachting',
  confirmed: 'Bevestigd',
  rejected: 'Afgewezen',
  cancelled: 'Geannuleerd',
};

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

export default function MyServiceBookings() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setItems(await api('/api/service-bookings/mine'));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function cancel(reference) {
    if (busy || !window.confirm('Deze servicereservering annuleren?')) return;

    setBusy(true);
    setError('');

    try {
      await api(`/api/service-bookings/${encodeURIComponent(reference)}/cancel`, {
        method: 'POST',
        body: '{}',
      });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className="panel">
      <h2>Mijn servicereserveringen</h2>

      {error && <p className="notice" role="alert">{error}</p>}
      {loading && <p role="status">Laden…</p>}

      {!loading && items.length === 0 && (
        <>
          <p>Je hebt nog geen restaurant- of butlerreserveringen.</p>
          <Link className="button" to="/services">Bekijk de services</Link>
        </>
      )}

      {items.map((item) => (
        <article className="panel" key={item.service_reference}>
          <p className="muted">{item.service_reference}</p>
          <h3>{item.service_name} · {item.park_name}</h3>
          <p>
            {item.requested_date} om {item.requested_time}
            {item.category === 'restaurant' && ` · ${item.party_size} personen`}
          </p>
          {item.notes && <p className="muted">{item.notes}</p>}
          <p><strong>{STATUS[item.status] || item.status}</strong></p>

          {['pending', 'confirmed'].includes(item.status) && item.requested_date >= today && (
            <button className="button" disabled={busy} onClick={() => cancel(item.service_reference)}>
              Annuleren
            </button>
          )}
        </article>
      ))}
    </section>
  );
}