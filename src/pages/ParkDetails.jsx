import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { countries } from '../data/countries';
import { money } from '../utils/format';
import useParks from '../hooks/useParks';
import useApi from '../hooks/useApi';
import '../styles/park-card.css';
import '../styles/park-details.css';

function nightsBetween(a, b) {
  if (!a || !b) return 0;
  const diff = (new Date(b) - new Date(a)) / 86400000;
  return diff > 0 ? Math.round(diff) : 0;
}

export default function ParkDetails() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();

  const { parks, loading, error } = useParks();

  const {
    data: allUnits,
    loading: unitsLoading,
    error: unitsError,
  } = useApi('/api/bookings/accommodations');

  const arrival = params.get('arrival') || '';
  const departure = params.get('departure') || '';
  const typeFilter = params.get('type') || '';
  const guests = Math.max(1, Math.min(12, Number(params.get('guests')) || 2));
  const nights = nightsBetween(arrival, departure);

  const [unavailable, setUnavailable] = useState([]);

  useEffect(() => {
    if (!arrival || !departure || departure <= arrival) {
      setUnavailable([]);
      return;
    }

    const controller = new AbortController();

    fetch(
      `/api/bookings/unavailable?arrival=${arrival}&departure=${departure}`,
      { signal: controller.signal }
    )
      .then((r) => r.json())
      .then((ids) => Array.isArray(ids) && setUnavailable(ids))
      .catch(() => {});

    return () => controller.abort();
  }, [arrival, departure]);

  const park = parks.find((item) => String(item.id) === String(id));

  const parkUnits = (allUnits || []).filter(
    (item) => String(item.park_id) === String(id)
  );

  const units = parkUnits.filter(
    (item) => !typeFilter || item.type_name === typeFilter
  );

  const allTypes = [...new Set(parkUnits.map((u) => u.type_name))];

  function setParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  function booking(unitId) {
    const next = new URLSearchParams(params);
    next.set('park', id);
    next.delete('type');
    if (unitId) next.set('accommodation', unitId);
    else next.delete('accommodation');
    return `/reserveren?${next}`;
  }

  if (loading) return <p role="status">Park laden…</p>;

  if (error) {
    return <p className="notice" role="alert">{error}</p>;
  }

  if (!park) {
    return (
      <>
        <h1>Park niet gevonden</h1>
        <Link to="/parken">Terug naar parken</Link>
      </>
    );
  }

  return (
    <div className="pd">
      <p className="pd-crumbs">
        <Link to={`/parken?${params}`}>Parken</Link> / {park.name}
      </p>

      <div className="pd-cover">
        {park.image_url ? (
          <img src={park.image_url} alt={park.name} />
        ) : (
          <div className={`art ${park.tone || 'forest'}`} />
        )}
      </div>

      <h1 className="pd-title">{park.name}</h1>

      <ul className="pd-chips">
        <li>
          📍 {park.region} · {countries[park.country] || park.country}
        </li>
        {allTypes.slice(0, 3).map((type) => (
          <li key={type}>{type}</li>
        ))}
        <li>Tot {park.capacity} personen</li>
      </ul>

      <div className="pd-grid">
        <div>
          <section>
            <h2>Even helemaal weg.</h2>
            <p>{park.description}</p>
          </section>

          <section>
            <h2>Kies je accommodatie</h2>

            {allTypes.length > 1 && (
              <label style={{ maxWidth: 260 }}>
                Type accommodatie
                <select
                  value={typeFilter}
                  onChange={(e) => setParam('type', e.target.value)}
                >
                  <option value="">Alle types</option>
                  {allTypes.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
            )}

            {unitsLoading && <p role="status">Accommodaties laden…</p>}

            {unitsError && (
              <p className="notice" role="alert">{unitsError}</p>
            )}

            {!unitsLoading && !unitsError && units.length === 0 && (
              <p>Geen accommodaties gevonden voor deze selectie.</p>
            )}

            {units.map((unit) => {
              const taken = unavailable.includes(String(unit.id));
              const tooSmall = Number(unit.max_guests) < guests;

              return (
                <article
                  className="pd-unit"
                  key={unit.id}
                  style={taken || tooSmall ? { opacity: 0.65 } : undefined}
                >
                  <img
                    src={unit.image_url || park.image_url}
                    alt=""
                    loading="lazy"
                  />

                  <div className="pd-unit-info">
                    <h3>{unit.name}</h3>
                    <p className="muted">
                      {unit.type_name} · Unit {unit.unit_number}
                    </p>
                    <p className="pd-unit-meta">
                      👥 Tot {unit.max_guests} personen · {unit.luxury_name}
                    </p>
                  </div>

                  <div className="pd-unit-buy">
                    <p>
                      Vanaf{' '}
                      <strong>{money(unit.base_price_per_night)}</strong> / nacht
                    </p>

                    {taken ? (
                      <span className="pd-taken">Bezet voor deze data</span>
                    ) : tooSmall ? (
                      <span className="pd-taken">
                        Te klein voor {guests} gasten
                      </span>
                    ) : (
                      <Link className="button" to={booking(unit.id)}>
                        Kies accommodatie
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          <section>
            <h2>Services</h2>
            <Link to={`/services?park=${park.id}`}>
              Bekijk de services van dit park →
            </Link>
          </section>
        </div>

        <aside className="pd-stay">
          <h2>Jouw verblijf</h2>

          <label>
            Aankomst
            <input
              type="date"
              value={arrival}
              onChange={(e) => setParam('arrival', e.target.value)}
            />
          </label>

          <label>
            Vertrek
            <input
              type="date"
              value={departure}
              min={arrival || undefined}
              onChange={(e) => setParam('departure', e.target.value)}
            />
          </label>

          <label>
            Gasten
            <select
              value={guests}
              onChange={(e) => setParam('guests', e.target.value)}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'gast' : 'gasten'}
                </option>
              ))}
            </select>
          </label>

          <hr />

          <p className="pd-summary">
            {nights > 0
              ? `${nights} ${nights === 1 ? 'nacht' : 'nachten'} geselecteerd`
              : 'Kies datums om de beschikbaarheid te zien'}
          </p>
          <p className="muted">
            Beschikbaarheid en tarieven worden direct gecontroleerd.
          </p>

          <Link className="button pd-cta" to={booking()}>
            Stel je verblijf samen
          </Link>
        </aside>
      </div>
    </div>
  );
}