import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import BuildRounded from '@mui/icons-material/BuildRounded';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import DirectionsCarOutlined from '@mui/icons-material/DirectionsCarOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { useEffect, useState } from 'react';
import '../styles/auth-showcase.css';

const slides = [
  {
    title: 'Cada orden, de la recepción a la entrega',
    text: 'Seguí el estado de cada vehículo, sus controles y su historial sin papeles sueltos.',
  },
  {
    title: 'Presupuestos que llegan por WhatsApp',
    text: 'Armá la cotización, enviala en un toque y convertila en orden cuando el cliente la acepta.',
  },
  {
    title: 'Agenda, stock y cobros en un solo lugar',
    text: 'Turnos con cupos, repuestos que se descuentan al usarlos y saldos al día.',
  },
] as const;

const ROTATION_MS = 6000;

/**
 * Ilustración animada: la llave del taller en el centro y los módulos del sistema girando
 * alrededor, con dos tarjetitas de ejemplo. Se usa en el panel de PC y en el encabezado de
 * celular. Es decorativa.
 */
export function AuthOrbitArt() {
  return (
    <div className="auth-showcase-art" aria-hidden="true">
      <div className="auth-orbit auth-orbit-outer" />
      <div className="auth-orbit auth-orbit-inner" />
      <div className="auth-hub">
        <BuildRounded />
      </div>
      {/* Los módulos giran despacio alrededor del centro; cada ícono se mantiene derecho. */}
      <div className="auth-orbit-ring">
        <span className="auth-bubble auth-bubble-1">
          <AssignmentOutlined />
        </span>
        <span className="auth-bubble auth-bubble-2">
          <RequestQuoteOutlined />
        </span>
        <span className="auth-bubble auth-bubble-3">
          <CalendarMonthOutlined />
        </span>
        <span className="auth-bubble auth-bubble-4">
          <Inventory2Outlined />
        </span>
        <span className="auth-bubble auth-bubble-5">
          <AccountBalanceWalletOutlined />
        </span>
        <span className="auth-bubble auth-bubble-6">
          <PeopleAltOutlined />
        </span>
      </div>
      <div className="auth-chip auth-chip-order">
        <DirectionsCarOutlined />
        <span>
          <strong>OT-0042</strong>
          <small>Listo para entregar</small>
        </span>
        <i className="auth-chip-dot" />
      </div>
      <div className="auth-chip auth-chip-estimate">
        <RequestQuoteOutlined />
        <span>
          <strong>Presupuesto aceptado</strong>
          <small>PRE-0108 · $ 185.000</small>
        </span>
      </div>
    </div>
  );
}

/** Panel ilustrado de las pantallas de acceso. Solo se muestra en pantallas anchas. */
export function AuthShowcase() {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const reduced = globalThis.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (paused || reduced) return;
    const timer = setInterval(
      () => setCurrent((index) => (index + 1) % slides.length),
      ROTATION_MS,
    );
    return () => clearInterval(timer);
  }, [paused]);

  const slide = slides[current];
  return (
    <aside
      className="auth-showcase"
      aria-label="Qué podés hacer con Tsgarage"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <AuthOrbitArt />
      {/* key: al cambiar de mensaje el texto entra con un fundido. */}
      <div className="auth-showcase-copy" key={current}>
        <h2>{slide.title}</h2>
        <p>{slide.text}</p>
      </div>
      <div className="auth-showcase-dots">
        {slides.map((item, index) => (
          <button
            key={item.title}
            type="button"
            aria-label={`Ver mensaje ${index + 1} de ${slides.length}`}
            aria-current={index === current ? 'true' : undefined}
            onClick={() => setCurrent(index)}
          />
        ))}
      </div>
    </aside>
  );
}
