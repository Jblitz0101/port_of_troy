import { Link } from 'react-router-dom';
import SearchBar from '../components/SearchBar';
import ParkCard from '../components/ParkCard';
import { countries } from '../data/countries';
import useParks from '../hooks/useParks';
import useApi from '../hooks/useApi';

export default function Home() {
  const { parks, loading, error } = useParks();

  const {
    data: units,
    loading: unitsLoading,
    error: unitsError,
  } = useApi('/api/bookings/accommodations');

  const types = [
    ...new Set((units || []).map((unit) => unit.type_name)),
  ];

  const countryCodes = [
    ...new Set(parks.map((park) => park.country)),
  ];

  return (
    <>
      <section className="hero">
        <div className="sun" aria-hidden="true" />

        <p className="eyebrow">EVEN HELEMAAL ERUIT</p>

        <h1>
          Jouw vakantie.
          <br />
          Een wereld aan rust.
        </h1>

        <p>
          Van een knus huisje tot een ruime villa.
          <br />
          Vind jouw plek, midden in het groen.
        </p>

        <Link className="button light" to="/parken">
          Ontdek onze parken →
        </Link>
      </section>

      <SearchBar />

      <div className="benefits">
        <span>Rust en ruimte</span>
        <span>Voor kleine en grote gezelschappen</span>
        <span>Bijzondere plekken om te ontdekken</span>
      </div>

      <section>
        <p className="eyebrow">VIND JOUW FAVORIETE PLEK</p>

        <h2>Kies een land.</h2>

        <div className="grid three">
          {countryCodes.map((code) => (
            <Link
              className="tile"
              key={code}
              to={`/parken?country=${code}`}
            >
              {countries[code] || code} →
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2>Buiten begint hier.</h2>

        {loading && <p role="status">Parken laden…</p>}

        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}

        {!loading && !error && parks.length === 0 && (
          <p>
            Er zijn nog geen actieve parken met accommodaties.
          </p>
        )}

        <div className="grid three">
          {parks.map((park) => (
            <ParkCard key={park.id} park={park} />
          ))}
        </div>
      </section>

      <section>
        <h2>Van knus tot bijzonder luxe.</h2>

        {unitsLoading && (
          <p role="status">Accommodatietypes laden…</p>
        )}

        {unitsError && (
          <p className="notice" role="alert">
            {unitsError}
          </p>
        )}

        <div className="grid five">
          {types.map((type) => (
            <Link
              className="tile"
              key={type}
              to="/parken"
            >
              {type}
            </Link>
          ))}
        </div>
      </section>

      <section className="banner">
        <h2>
          Minder moeten.
          <br />
          Meer samen zijn.
        </h2>

        <p>
          Maak je vakantie compleet met wellness, restaurants
          en activiteiten.
        </p>

        <Link className="button light" to="/services">
          Bekijk services →
        </Link>
      </section>
    </>
  );
}