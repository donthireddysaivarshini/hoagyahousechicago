import React, { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { reverseGeocodeLocation } from "../../services/api";

const STORE_LAT = 41.76563;
const STORE_LNG = -87.56627;

const haversineMilesFallback = (lat: number, lng: number): number => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(STORE_LAT - lat);
  const dLng = toRad(STORE_LNG - lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat)) * Math.cos(toRad(STORE_LAT)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
};

export interface MapPickedLocation {
  lat: number;
  lng: number;
  street: string;
  zipCode: string;
  matchedAddress: string;
  distanceMiles: number;
  eligible: boolean;
}

interface DeliveryMapModalProps {
  isOpen: boolean;
  initialLat?: number | null;
  initialLng?: number | null;
  maxRadiusMiles: number;
  autoLocateOnOpen?: boolean;
  onClose: () => void;
  onConfirmLocation: (loc: MapPickedLocation) => void;
}

export const DeliveryMapModal: React.FC<DeliveryMapModalProps> = ({
  isOpen,
  initialLat,
  initialLng,
  maxRadiusMiles,
  autoLocateOnOpen = false,
  onClose,
  onConfirmLocation,
}) => {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const customerMarkerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  const initParamsRef = useRef({ initialLat, initialLng, maxRadiusMiles, autoLocateOnOpen });
  initParamsRef.current = { initialLat, initialLng, maxRadiusMiles, autoLocateOnOpen };

  const [pinCoords, setPinCoords] = useState<{ lat: number; lng: number }>({
    lat: initialLat ?? 41.763981,
    lng: initialLng ?? -87.560626,
  });
  const [isChecking, setIsChecking] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [probe, setProbe] = useState<MapPickedLocation | null>(null);

  const checkCoordinates = useCallback(async (lat: number, lng: number) => {
    setIsChecking(true);
    try {
      const res = await reverseGeocodeLocation(lat, lng);
      const fallbackStreet = `Pinned (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      setProbe({
        lat,
        lng,
        street: res.street || fallbackStreet,
        zipCode: res.zipCode || "",
        matchedAddress: res.matchedAddress || fallbackStreet,
        distanceMiles: res.distanceMiles,
        eligible: res.deliveryEligible,
      });
    } catch {
      const fallbackStreet = `Pinned (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      const estMiles = haversineMilesFallback(lat, lng);
      const maxMi = initParamsRef.current.maxRadiusMiles || 3.0;
      setProbe({
        lat,
        lng,
        street: fallbackStreet,
        zipCode: "",
        matchedAddress: fallbackStreet,
        distanceMiles: estMiles,
        eligible: estMiles <= maxMi,
      });
    } finally {
      setIsChecking(false);
    }
  }, []);

  const movePin = useCallback(
    (lat: number, lng: number, panTo = false) => {
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      setPinCoords({ lat: roundedLat, lng: roundedLng });
      if (customerMarkerRef.current) {
        customerMarkerRef.current.setLatLng([roundedLat, roundedLng]);
      }
      if (panTo && mapRef.current) {
        mapRef.current.setView([roundedLat, roundedLng], 15, { animate: true });
      }
      checkCoordinates(roundedLat, roundedLng);
    },
    [checkCoordinates]
  );

  const triggerGpsLocate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("GPS is not supported in this browser. Tap anywhere on the map or drag the pin.");
      return;
    }
    setIsLocating(true);
    setGpsError(null);

    const onSuccess = (pos: GeolocationPosition) => {
      setIsLocating(false);
      setGpsError(null);
      movePin(pos.coords.latitude, pos.coords.longitude, true);
    };

    const onFinalError = (err: GeolocationPositionError) => {
      setIsLocating(false);
      if (err?.code === 1) {
        setGpsError("Location permission was denied. Enable Location in browser site settings, or tap/drag the pin directly on the map.");
      } else {
        setGpsError("Your device could not lock a GPS signal right now. Tap anywhere on the map or drag the orange pin to choose your spot.");
      }
    };

    // Try standard fast OS/Wi-Fi location fallback cleanly if high-accuracy GPS fails on desktop
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err.code === 1) {
          onFinalError(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          onSuccess,
          onFinalError,
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
        );
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
    );
  }, [movePin]);

  // Initialize Leaflet map ONLY once when modal opens (never reset on parent re-renders)
  useEffect(() => {
    if (!isOpen || !mapHostRef.current) return;

    const { initialLat: iLat, initialLng: iLng, maxRadiusMiles: radiusMi, autoLocateOnOpen: autoLoc } =
      initParamsRef.current;

    const startLat = iLat ?? 41.763981;
    const startLng = iLng ?? -87.560626;
    setGpsError(null);
    setPinCoords({ lat: startLat, lng: startLng });

    const map = L.map(mapHostRef.current, {
      center: [startLat, startLng],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const circle = L.circle([STORE_LAT, STORE_LNG], {
      radius: radiusMi * 1609.344,
      color: "#d97706",
      weight: 2,
      dashArray: "6 5",
      fillColor: "#f39200",
      fillOpacity: 0.1,
    }).addTo(map);
    circleRef.current = circle;

    // Hoagy House Store Pin
    const storeIcon = L.divIcon({
      className: "hh-map-store-pin",
      html: `<div style="background:#18120e;color:#ffb834;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #f39200;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.35);">Hoagy House</div>`,
      iconSize: [96, 26],
      iconAnchor: [48, 13],
    });
    L.marker([STORE_LAT, STORE_LNG], { icon: storeIcon }).addTo(map);

    // Draggable Customer Delivery Pin
    const customerIcon = L.divIcon({
      className: "hh-map-customer-pin",
      html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;background:#e94e1b;border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 4px 12px rgba(0,0,0,0.4);cursor:grab;"><div style="width:9px;height:9px;border-radius:50%;background:#ffffff;margin:7px auto 0;"></div></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
    });

    const marker = L.marker([startLat, startLng], {
      icon: customerIcon,
      draggable: true,
      autoPan: true,
    }).addTo(map);

    marker.on("drag", () => {
      const pos = marker.getLatLng();
      setPinCoords({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
    });

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      movePin(pos.lat, pos.lng, false);
    });

    map.on("click", (evt: L.LeafletMouseEvent) => {
      movePin(evt.latlng.lat, evt.latlng.lng, false);
    });

    mapRef.current = map;
    customerMarkerRef.current = marker;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    if (autoLoc) {
      triggerGpsLocate();
    } else {
      checkCoordinates(startLat, startLng);
    }

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      customerMarkerRef.current = null;
      circleRef.current = null;
    };
  }, [isOpen, movePin, triggerGpsLocate, checkCoordinates]);

  // Keep radius circle updated without recreating the map
  useEffect(() => {
    if (circleRef.current) {
      circleRef.current.setRadius(maxRadiusMiles * 1609.344);
    }
  }, [maxRadiusMiles]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select Delivery Pin on Map"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10050,
        backgroundColor: "rgba(24, 18, 14, 0.65)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "14px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "680px",
          background: "#ffffff",
          borderRadius: "20px",
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(0,0,0,0.3)",
          display: "flex",
          flexDirection: "column",
          maxHeight: "92vh",
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid rgba(28, 21, 16, 0.08)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800, color: "#18120e" }}>
              Select Delivery Pin
            </h3>
            <div style={{ fontSize: "0.78rem", color: "#5c5249" }}>
              Tap map or drag orange pin inside the {maxRadiusMiles}-mile circle
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              border: "1px solid rgba(28, 21, 16, 0.14)",
              background: "#fbf8f4",
              color: "#18120e",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            ✕
          </button>
        </div>

        {/* Map Controls Row */}
        <div
          style={{
            padding: "10px 18px",
            background: "#fbf8f4",
            borderBottom: "1px solid rgba(28, 21, 16, 0.08)",
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            alignItems: "center",
          }}
        >
          <button
            type="button"
            onClick={triggerGpsLocate}
            disabled={isLocating}
            className="orders-action-btn orders-action-btn--primary"
            style={{ height: "36px", minHeight: "36px", padding: "0 14px", fontSize: "0.76rem" }}
          >
            {isLocating ? "Finding GPS..." : "Use My Current GPS"}
          </button>
          <button
            type="button"
            onClick={() => movePin(41.763981, -87.560626, true)}
            className="orders-action-btn orders-action-btn--secondary"
            style={{ height: "36px", minHeight: "36px", padding: "0 12px", fontSize: "0.76rem" }}
          >
            Jump to Hoagy House Area
          </button>
        </div>

        {/* Leaflet Map Container */}
        <div
          ref={mapHostRef}
          className="hh-leaflet-map-host"
          style={{
            width: "100%",
            height: "clamp(260px, 42vh, 360px)",
            background: "#efe8dc",
            position: "relative",
          }}
        />

        {/* Selected Location Readout & Confirm */}
        <div style={{ padding: "14px 18px", background: "#ffffff" }}>
          {gpsError && (
            <div style={{ fontSize: "0.78rem", color: "#b91c1c", marginBottom: "8px", fontWeight: 600 }}>
              {gpsError}
            </div>
          )}

          <div
            style={{
              padding: "10px 12px",
              borderRadius: "10px",
              marginBottom: "12px",
              background: probe?.eligible === false ? "rgba(220, 38, 38, 0.08)" : "rgba(21, 128, 61, 0.08)",
              border: `1px solid ${probe?.eligible === false ? "rgba(220, 38, 38, 0.35)" : "rgba(21, 128, 61, 0.3)"}`,
              color: probe?.eligible === false ? "#b91c1c" : "#15803d",
              fontSize: "0.82rem",
              lineHeight: 1.4,
            }}
          >
            {isChecking ? (
              <span>Checking driving distance &amp; address...</span>
            ) : probe ? (
              <>
                <div style={{ fontWeight: 700 }}>
                  {probe.eligible
                    ? `✓ ${probe.distanceMiles} miles away — Inside delivery zone`
                    : `✗ ${probe.distanceMiles} miles away — Outside ${maxRadiusMiles}-mile zone`}
                </div>
                <div style={{ fontSize: "0.76rem", color: "#4a3e34", marginTop: "2px" }}>
                  {probe.street ? `${probe.street} · ` : ""}
                  {probe.zipCode ? `ZIP ${probe.zipCode} · ` : ""}
                  ({pinCoords.lat.toFixed(5)}, {pinCoords.lng.toFixed(5)})
                </div>
              </>
            ) : (
              <span>Tap anywhere on the map to select your delivery location.</span>
            )}
          </div>

          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={onClose}
              className="orders-action-btn orders-action-btn--secondary"
              style={{ height: "42px", minHeight: "42px" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isChecking}
              onClick={() => {
                const chosen: MapPickedLocation = probe || {
                  lat: pinCoords.lat,
                  lng: pinCoords.lng,
                  street: `Pinned (${pinCoords.lat.toFixed(5)}, ${pinCoords.lng.toFixed(5)})`,
                  zipCode: "",
                  matchedAddress: `${pinCoords.lat.toFixed(5)}, ${pinCoords.lng.toFixed(5)}`,
                  distanceMiles: 0,
                  eligible: true,
                };
                onConfirmLocation(chosen);
              }}
              className="orders-action-btn orders-action-btn--primary"
              style={{ height: "42px", minHeight: "42px" }}
            >
              Confirm Pinned Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeliveryMapModal;
