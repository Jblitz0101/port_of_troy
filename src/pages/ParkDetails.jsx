import {
  Link,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import { countries } from '../data/countries';
import { money } from '../utils/format';
import useParks from '../hooks/useParks';
import useApi from '../hooks/useApi';
import '../styles/park-card.css';

export default function ParkDetails() {
  const { id } = useParams();
  const [params] = useSearchParams();

  const { parks, loading, error } = useParks();

  const {
    data: allUnits,
    loading: unitsLoading,
    error: unitsError,
  } = useApi('/api/bookings/accommodations');

  const park = parks.find(
    (item) => String(item.id) === String(id)
  );

  const units = (allUnits || []).filter(
    (item) => String(item.park_id) === String(id)
  );

  function booking(unitId) {
    const next = new URLSearchParams(params);

    next.set('park', id);
    next.delete('type');

    if (unitId) {
      next.set('accommodation', unitId);
    } else {
      next.delete('accommodation');
    }

    return `/reserveren?${next}`;
  }

  if (loading) {
    return <p role="status">Park laden…</p>;
  }

  if (error) {
    return (
      <p className="notice" role="alert">
        {error}
      </p>
    );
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
    <>
      <p>
        <Link to={`/parken?${params}`}>Parken</Link>
        {' / '}
        {park.name}
      </p>

      {park.image_url && (
        <img
          className="park-detail-cover"
          src={park.image_url}
          alt={park.name}
        />
      )}

      <h1>{park.name}</h1>

      <p>
        {park.region} ·{' '}
        {countries[park.country] || park.country}
      </p>

      <div className="layout right">
        <div>
          <section>
            <h2>Even helemaal weg.</h2>
            <p>{park.description}</p>
          </section>

          <section>
            <h2>Kies je accommodatie</h2>

            <p className="muted">
              Accommodaties uit PostgreSQL. Getoonde bedragen
              zijn basisprijzen; beschikbaarheid en
              seizoensprijzen worden bij het reserveren
              gecontroleerd.
            </p>

            {unitsLoading && (
              <p role="status">Accommodaties laden…</p>
            )}

            {unitsError && (
              <p className="notice" role="alert">
                {unitsError}
              </p>
            )}

            {!unitsLoading &&
              !unitsError &&
              units.length === 0 && (
                <p>Geen actieve accommodaties gevonden.</p>
              )}

            {units.map((unit) => (
              <article
                className="panel unit"
                key={unit.id}
              >
                <div>
                  <h3>{unit.name}</h3>

                  <p>
                    {unit.type_name} · Unit {unit.unit_number}
                  </p>

                  <p>Tot {unit.max_guests} personen</p>

                  <p>
                    Basisprijs{' '}
                    {money(unit.base_price_per_night)} / nacht
                  </p>
                </div>

                <Link
                  className="button"
                  to={booking(unit.id)}
                >
                  Kies
                </Link>
              </article>
            ))}
          </section>

          <section>
            <h2>Services</h2>

            <Link to={`/services?park=${park.id}`}>
              Bekijk de services van dit park →
            </Link>
          </section>
        </div>

        <aside className="panel">
          <h2>Jouw verblijf</h2>

          <p>
            {params.get('arrival') || 'Aankomst kiezen'}
            {' → '}
            {params.get('departure') || 'Vertrek kiezen'}
          </p>

          <Link
            className="button"
            to={booking()}
          >
            Stel je verblijf samen
          </Link>
        </aside>
      </div>
    </>
  );
}