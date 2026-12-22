import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Circle, useMap, useMapEvents, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import clsx from 'clsx';
import { avatarColor, initials, inr } from '../lib/format';
import type { LatLng } from '../lib/types';

// OpenStreetMap standard tiles (free, no key, light use only). Swap for Ola Maps /
// Mapbox / Google in production.
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export function BaseMap({ center, zoom = 13, className, children, scrollWheel = false }: { center: LatLng; zoom?: number; className?: string; children?: ReactNode; scrollWheel?: boolean }) {
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={zoom} className={clsx('h-full w-full', className)} scrollWheelZoom={scrollWheel} zoomControl={false} attributionControl>
      <TileLayer url={TILES} attribution={ATTR} maxZoom={19} />
      <ZoomButtons />
      <InvalidateOnResize />
      {children}
    </MapContainer>
  );
}

function ZoomButtons() {
  const map = useMap();
  useEffect(() => {
    const z = L.control.zoom({ position: 'bottomright' });
    z.addTo(map);
    return () => {
      z.remove();
    };
  }, [map]);
  return null;
}

const iconCache = new Map<string, L.DivIcon>();
function divIcon(html: string) {
  let i = iconCache.get(html);
  if (!i) {
    i = L.divIcon({ html, className: '', iconSize: [0, 0] });
    iconCache.set(html, i);
  }
  return i;
}

export function JobPin({ position, pay, urgent, active, onClick, label }: { position: LatLng; pay: number; urgent?: boolean; active?: boolean; onClick?: () => void; label?: string }) {
  const icon = useMemo(() => divIcon(`<div class="pin-job${urgent ? ' is-urgent' : ''}${active ? ' is-active' : ''}">${inr(pay)}</div>`), [pay, urgent, active]);
  return (
    <Marker position={[position.lat, position.lng]} icon={icon} zIndexOffset={active ? 1000 : 0} eventHandlers={onClick ? { click: onClick } : undefined}>
      {label && <Tooltip direction="top" offset={[0, -34]}>{label}</Tooltip>}
    </Marker>
  );
}

export function VenuePin({ position, label }: { position: LatLng; label?: string }) {
  const icon = useMemo(() => divIcon('<div class="pin-venue"><span>₹</span></div>'), []);
  return (
    <Marker position={[position.lat, position.lng]} icon={icon} zIndexOffset={500}>
      {label && <Tooltip direction="top" offset={[0, -40]} permanent className="!rounded-lg !font-semibold">{label}</Tooltip>}
    </Marker>
  );
}

export function PersonPin({ position, name, eta, live, color, me }: { position: LatLng; name: string; eta?: string; live?: boolean; color?: string; me?: boolean }) {
  const bg = color || (me ? '#245E8F' : avatarColor(name));
  const html = `<div class="pin-person${live ? ' pin-pulse' : ''}" style="background:${bg};color:${bg}"><span style="color:#fff">${me ? 'You' : initials(name)}</span>${eta ? `<span class="eta">${eta}</span>` : ''}</div>`;
  const icon = useMemo(() => divIcon(html), [html]);
  return <Marker position={[position.lat, position.lng]} icon={icon} zIndexOffset={800} />;
}

export function Dot({ position, color = '#1F8A5B', title }: { position: LatLng; color?: string; title?: string }) {
  const icon = useMemo(() => divIcon(`<div class="pin-dot" style="background:${color}"></div>`), [color]);
  return <Marker position={[position.lat, position.lng]} icon={icon}>{title && <Tooltip>{title}</Tooltip>}</Marker>;
}

export function RouteLine({ points, color = '#2E2A7A', dashed }: { points: LatLng[]; color?: string; dashed?: boolean }) {
  if (points.length < 2) return null;
  return (
    <>
      <Polyline positions={points.map((p) => [p.lat, p.lng])} pathOptions={{ color: '#fff', weight: 8, opacity: 0.9 }} />
      <Polyline positions={points.map((p) => [p.lat, p.lng])} pathOptions={{ color, weight: 5, opacity: 0.9, dashArray: dashed ? '2 10' : undefined, lineCap: 'round' }} />
    </>
  );
}

export function Rings({ center, radiiKm, activeIndex }: { center: LatLng; radiiKm: number[]; activeIndex: number }) {
  return (
    <>
      {radiiKm.map((r, i) => (
        <Circle
          key={r}
          center={[center.lat, center.lng]}
          radius={r * 1000}
          pathOptions={{
            color: i === activeIndex ? '#D93B30' : '#2E2A7A',
            weight: i === activeIndex ? 2 : 1,
            opacity: i <= activeIndex ? 0.8 : 0.25,
            fillOpacity: i === activeIndex ? 0.06 : 0,
            dashArray: i === activeIndex ? undefined : '4 6',
          }}
        />
      ))}
    </>
  );
}

export function FitBounds({ points, padding = 48, maxZoom = 15, deps = '' }: { points: (LatLng | null | undefined)[]; padding?: number; maxZoom?: number; deps?: string }) {
  const map = useMap();
  const first = useRef(true);
  const valid = points.filter(Boolean) as LatLng[];
  const key = deps || valid.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join('|');
  useEffect(() => {
    if (!valid.length) return;
    map.invalidateSize({ animate: false }); // the map may have just been made bigger or smaller
    // no zoom animation on opening: Leaflet throws if the map is closed in the middle of one
    const animate = first.current ? false : undefined;
    first.current = false;
    if (valid.length === 1) map.setView([valid[0].lat, valid[0].lng], Math.min(maxZoom, 14), { animate });
    else map.fitBounds(L.latLngBounds(valid.map((p) => [p.lat, p.lng])), { padding: [padding, padding], maxZoom, animate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export function ClickToPick({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

// Leaflet measures its box once. Re-measure whenever the box changes size
// (grid layouts settling, tabs switching, sidebars collapsing).
export function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize());
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [map]);
  return null;
}
