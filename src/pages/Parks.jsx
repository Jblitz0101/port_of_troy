import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import SearchBar from '../components/SearchBar';
import ParkCard from '../components/ParkCard';
import { countries } from '../data/countries';
import useParks from '../hooks/useParks';
import useApi from '../hooks/useApi';

export default function Parks() {
  const { parks, loading, error } = useParks();
  const [params, setParams] = useSearchParams();

  const country = params.get('country') || '';
  const type = params.get('type') || '';
  const luxury = Number(params.get('luxury')) || 0;
  const arrival = params.get('arrival') || '';
  const departure = params.get('departure') || '';
  const sort = params.get('sort') || 'name';

  const guests = Math.max(
    1,
    Math.min(12, Number(params.get('guests')) || 2)
  );

  const max = Math.max(0, Number(params.get('maxPrice')) || 0);

  const { data: allUnits } = useApi('/api/bookings/accommodations');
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

  const units = allUnits || [];
  const types = [...new Set(units.map((u) => u.type_name))];

  const luxuryOptions = [
    ...new Map(
      units.map((u) => [
        u.luxury_level_id,
        { id: u.luxury_level_id, name: u.luxury_name, order: u.luxury_order },
      ])
    ).values(),
  ].sort((a, b) => a.order - b.order);

  function matchingUnits(parkId) {
    return units.filter(
      (u) =>
        String(u.park_id) === String(parkId) &&
        Number(u.max_guests) >= guests &&
        (!type || u.type_name === type) &&
        (!luxury || Number(u.luxury_level_id) === luxury) &&
        (!max || Number(u.base_price_per_night) <= max) &&
        !unavailable.includes(String(u.id))
    );
  }

  const results = parks
    .filter(
      (park) =>
        (!country || park.country === country) &&
        (!allUnits || matchingUnits(park.id).length > 0)
    )
    .sort((a, b) =>
      sort === 'price'
        ? Number(a.price) - Number(b.price)
        : a.name.localeCompare(b.name)
    );

  function update(key, value) {
    const next = new URLSearchParams(params);

    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }

    setParams(next, { replace: true });
  }

  return (
    <>
      <p className="muted">Home / Parken</p>

      <h1>Vind jouw vakantiepark.</h1>

      <SearchBar />

      <p className="notice">
        Je ziet alleen parken met vrije accommodaties voor jouw filters.
        De definitieve prijs wordt bij het reserveren berekend.
      </p>

      <div className="layout">
        <aside className="panel">
          <h2>Filters</h2>

          <label>
            Land
            <select
              value={country}
              onChange={(event) => update('country', event.target.value)}
            >
              <option value="">Alle landen</option>

              {Object.entries(countries).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Personen
            <input
              type="number"
              min="1"
              max="12"
              value={guests}
              onChange={(event) => update('guests', event.target.value)}
            />
          </label>

          <label>
            Type accommodatie
            <select
              value={type}
              onChange={(event) => update('type', event.target.value)}
            >
              <option value="">Alle types</option>

              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label>
            Luxeniveau
            <select
              value={luxury || ''}
              onChange={(event) => update('luxury', event.target.value)}
            >
              <option value="">Alle niveaus</option>

              {luxuryOptions.map((level) => (
                <option key={level.id} value={level.id}>
                  {level.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Aankomst
            <input
              type="date"
              value={arrival}
              onChange={(event) => update('arrival', event.target.value)}
            />
          </label>

          <label>
            Vertrek
            <input
              type="date"
              min={arrival || undefined}
              value={departure}
              onChange={(event) => update('departure', event.target.value)}
            />
          </label>

          <label>
            Maximale basisprijs per nacht (€)
            <input
              type="number"
              min="0"
              step="1"
              value={max || ''}
              placeholder="Geen maximum"
              onChange={(event) => update('maxPrice', event.target.value)}
            />
          </label>

          <label>
            Sorteren
            <select
              value={sort}
              onChange={(event) => update('sort', event.target.value)}
            >
              <option value="name">Naam</option>
              <option value="price">Prijs: laag naar hoog</option>
            </select>
          </label>
        </aside>

        <section>
          {loading && <p role="status">Parken laden…</p>}

          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}

          {!loading && !error && (
            <h2 aria-live="polite">
              {results.length} {results.length === 1 ? 'park' : 'parken'}{' '}
              gevonden
            </h2>
          )}

          {results.map((park) => (
            <ParkCard
              key={park.id}
              park={park}
              query={params.toString()}
              horizontal
            />
          ))}

          {!loading && !error && results.length === 0 && (
            <p>Geen resultaten. Pas je filters aan.</p>
          )}
        </section>
      </div>
    </>
  );
}