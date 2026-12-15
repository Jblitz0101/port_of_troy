import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/hero.css';

export default function HeroSlider({ parks }) {
  const images = parks
    .filter((p) => p.image_url)
    .map((p) => ({ src: p.image_url, name: p.name }));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (images.length < 2 || paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % images.length), 5000);
    return () => clearInterval(id);
  }, [images.length, paused]);

  return (
    <section
      className="hero-photo"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="hero-slides" aria-hidden="true">
        {images.map((img, i) => (
          <img
            key={img.src}
            src={img.src}
            alt=""
            className={i === index ? 'active' : ''}
            loading={i === 0 ? 'eager' : 'lazy'}
          />
        ))}
      </div>
      <div className="hero-shade" />

      <div className="hero-content">
        <p className="pill">EVEN HELEMAAL ERUIT</p>
        <h1>Jouw vakantie.<br />Een wereld aan rust.</h1>
        <p className="hero-sub">
          Van een knus huisje tot een luxe villa.<br />
          Vind jouw plek, midden in de natuur.
        </p>
        <Link className="button" to="/parken">Ontdek onze parken →</Link>
      </div>

      {images[index] && <p className="hero-caption">{images[index].name}</p>}

      {images.length > 1 && (
        <div className="hero-dots">
          {images.map((img, i) => (
            <button
              key={img.src}
              type="button"
              aria-label={`Toon foto ${i + 1}`}
              className={i === index ? 'active' : ''}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}