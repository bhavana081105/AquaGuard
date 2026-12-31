import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { WeeklyDashboardVillage } from '../types';
import { RISK_PALETTE } from './RiskBadge';

interface WeeklyVillageMapProps {
  villages: WeeklyDashboardVillage[];
  heightClass?: string;
}

const TELANGANA_CENTER: [number, number] = [17.95, 79.15];

export function WeeklyVillageMap({ villages, heightClass = 'h-[340px]' }: WeeklyVillageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { center: TELANGANA_CENTER, zoom: 7, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    villages.forEach((village) => {
      const palette = RISK_PALETTE[village.predicted_risk];
      const marker = L.circleMarker([village.latitude, village.longitude], {
        radius: 8, fillColor: palette.hex, color: '#fff', weight: 2, fillOpacity: 0.9,
      });
      marker.bindPopup(
        '<strong>' + village.village_name.replace(/[&<>"]/g, '') + '</strong><br/>' +
        village.district.replace(/[&<>"]/g, '') + '<br/>Risk: ' + village.predicted_risk +
        '<br/>Model confidence: ' + village.prediction_confidence_pct.toFixed(1) + '%'
      );
      marker.addTo(layer);
      bounds.push([village.latitude, village.longitude]);
    });
    if (bounds.length) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 9 });
    else map.setView(TELANGANA_CENTER, 7);
  }, [villages]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
        <div className="flex gap-4">
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-emerald-700" />Low</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-600" />Medium</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red-600" />High</span>
        </div>
        <span>{villages.length} villages with weekly predictions · Synthetic coordinates</span>
      </div>
    </div>
  );
}
