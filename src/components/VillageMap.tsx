import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { VillageRecord } from '../types';
import { RISK_PALETTE } from './RiskBadge';

interface VillageMapProps {
  villages: VillageRecord[];
  heightClass?: string;
  selectedVillageId?: string | null;
  onSelectVillage?: (village: VillageRecord) => void;
  interactive?: boolean;
}

const TELANGANA_CENTER: [number, number] = [17.95, 79.15];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function VillageMap({
  villages,
  heightClass = 'h-[420px]',
  selectedVillageId = null,
  onSelectVillage,
  interactive = true,
}: VillageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: TELANGANA_CENTER,
      zoom: 7,
      scrollWheelZoom: interactive,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [interactive]);

  // Update markers whenever villages or selectedVillageId changes
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const bounds: [number, number][] = [];

    villages.forEach((village) => {
      const palette = RISK_PALETTE[village.predictedRisk];
      const isSelected = selectedVillageId === village.villageId;

      const marker = L.circleMarker([village.latitude, village.longitude], {
        radius: isSelected ? 11 : village.predictedRisk === 'High' ? 9 : 7.5,
        fillColor: palette.hex,
        color: isSelected ? '#0f172a' : '#ffffff',
        weight: isSelected ? 3 : 2,
        opacity: 1,
        fillOpacity: 0.9,
      });

      const popupHtml = `
        <div style="padding:12px 14px;min-width:210px;font-family:'Public Sans',sans-serif;color:#0f172a;">
          <div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:600;font-size:13px;margin-bottom:2px;">
            ${escapeHtml(village.villageName)}
          </div>
          <div style="font-size:11px;color:#64748b;margin-bottom:8px;">
            ${escapeHtml(village.district)} district · Synthetic coordinate
          </div>
          <div style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:12px;border-top:1px solid #e2e8f0;padding-top:8px;">
            <span style="color:#475569;">Risk level</span>
            <span style="font-weight:600;color:${palette.hex};">${escapeHtml(village.predictedRisk)}</span>
            <span style="color:#475569;">Predicted cases</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-weight:500;">${village.predictedCasesNextMonth}</span>
            <span style="color:#475569;">Confidence</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-weight:500;">${village.predictionConfidencePct}%</span>
            <span style="color:#475569;">Lat / Lng</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:11px;">${village.latitude.toFixed(3)}, ${village.longitude.toFixed(3)}</span>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        onSelectVillage?.(village);
      });

      marker.addTo(layerGroup);
      bounds.push([village.latitude, village.longitude]);
    });

    if (bounds.length > 0 && !selectedVillageId) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 9 });
    } else if (selectedVillageId) {
      const target = villages.find((v) => v.villageId === selectedVillageId);
      if (target) {
        map.panTo([target.latitude, target.longitude], { animate: true, duration: 0.4 });
      }
    }
  }, [villages, selectedVillageId, onSelectVillage]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-700" aria-hidden="true" />
            Low risk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" />
            Medium risk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
            High risk
          </span>
        </div>
        <span className="text-slate-500">
          {villages.length} fictional village{villages.length === 1 ? '' : 's'} shown · Telangana, India
        </span>
      </div>
    </div>
  );
}
