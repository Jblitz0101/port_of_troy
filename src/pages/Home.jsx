import { Link } from 'react-router-dom';
import SearchBar from '../components/SearchBar';
import ParkCard from '../components/ParkCard';
import HeroSlider from '../components/heroslider';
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
      <HeroSlider parks={parks} />

      <div className="search-over">
        <SearchBar />
      </div>

      <div className="benefits">
        <span>✓ Rust en ruimte</span>
        <span>✓ Voor kleine en grote gezelschappen</span>
        <span>✓ Bijzondere plekken om te ontdekken</span>
      </div>

      <section>
        <p className="eyebrow">VIND JOUW FAVORIETE PLEK</p>

        <h2>Kies een land of natuurgebied</h2>

        <div className="grid three">
          {countryCodes.map((code) => {
            const list = parks.filter((p) => p.country === code);
            const cover = list.find((p) => p.image_url)?.image_url;

            return (
              <Link
                className="country-tile"
                key={code}
                to={`/parken?country=${code}`}
              >
                {cover && <img src={cover} alt="" loading="lazy" />}
                <div>
                  <h3>{countries[code] || code}</h3>
                  <span>
                    {list.length} {list.length === 1 ? 'park' : 'parken'}
                  </span>
                </div>
              </Link>
            );
          })}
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
          <p>Er zijn nog geen actieve parken met accommodaties.</p>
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
            <Link className="tile" key={type} to="/parken">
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