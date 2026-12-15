"use client";

import { useEffect, useRef, useState } from "react";
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap, Popup as MapLibrePopup } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const BUNDLED_BOUNDARIES_PATH = "/merged_simplified2_filtered_filtered.geojson";
const BOUNDARIES_URL = `https://d3504fvjlgxbmf.cloudfront.net${BUNDLED_BOUNDARIES_PATH}`;
const BOUNDARIES_SOURCE = "meeting-boundaries";
const MIN_ZOOM = -1;
const MAX_ZOOM = 17;
const MAX_MERCATOR_LATITUDE = 85.05112878;

interface MeetingLocation {
    region: string;
    admin: string;
}

async function fetchMeetingLocations(signal: AbortSignal): Promise<MeetingLocation[]> {
    const response = await fetch("/g_data.json", { signal });
    if (!response.ok) {
        throw new Error(`Meeting data request failed (${response.status})`);
    }
    const { meetings }: { meetings: MeetingLocation[] } = await response.json();
    if (!Array.isArray(meetings)) {
        throw new Error("Meeting data is missing the meetings array");
    }
    return meetings;
}

function addRegionInspector(map: MapLibreMap, Popup: typeof MapLibrePopup) {
    const layerId = "region-inspector";
    map.addLayer({
        id: layerId,
        type: "fill",
        source: BOUNDARIES_SOURCE,
        paint: { "fill-opacity": 0 },
    });

    const popup = new Popup({ maxWidth: "min(28rem, calc(100vw - 2rem))" });
    map.on("click", layerId, ({ features, lngLat }) => {
        const properties = features?.[0]?.properties;
        if (!properties || typeof properties.admin !== "string") return;

        const json = JSON.stringify({
            name: properties.name ?? null,
            admin: properties.admin,
        });
        const text = document.createElement("pre");
        text.className = "select-all whitespace-pre-wrap break-words text-xs";
        text.textContent = json;

        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "mt-2 underline";
        copy.textContent = "Kopioi JSON";
        copy.setAttribute("aria-live", "polite");
        copy.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(json);
                copy.textContent = "Kopioitu";
            } catch {
                copy.textContent = "Kopiointi epäonnistui";
            }
        });

        const content = document.createElement("div");
        content.className = "pr-3 text-black";
        content.append(text, copy);
        popup.setLngLat(lngLat).setDOMContent(content).addTo(map);
    });
}

function addMeetingAreas(
    map: MapLibreMap,
    meetings: MeetingLocation[] | null,
    InspectorPopup?: typeof MapLibrePopup,
) {
    if (!meetings && !InspectorPopup) return;

    const regions = [...new Set(meetings?.map(({ region }) => region))];
    const countries = [...new Set(meetings?.map(({ admin }) => admin))];
    const isMeetingRegion: ExpressionSpecification = ["in", ["get", "name"], ["literal", regions]];
    const isMeetingCountry: ExpressionSpecification = ["in", ["get", "admin"], ["literal", countries]];
    const isMeetingArea: ExpressionSpecification = ["any", isMeetingRegion, isMeetingCountry];
    const highlightOptions = {
        source: BOUNDARIES_SOURCE,
        ...(InspectorPopup ? { filter: isMeetingArea } : {}),
    };

    map.addSource(BOUNDARIES_SOURCE, {
        type: "geojson",
        data: BOUNDARIES_URL,
        ...(InspectorPopup ? {} : { filter: isMeetingArea }),
    });
    map.addLayer({
        id: "meeting-area-fill",
        type: "fill",
        ...highlightOptions,
        paint: {
            "fill-color": "red",
            "fill-opacity": ["case", isMeetingRegion, 0.5, 0.2],
        },
    });
    map.addLayer({
        id: "meeting-area-outline",
        type: "line",
        ...highlightOptions,
        paint: {
            "line-color": ["case", isMeetingRegion, "white", "#3388ff"],
            "line-opacity": ["case", isMeetingRegion, 0.8, 1],
            "line-width": 1,
            "line-dasharray": [2, 2],
        },
    });

    if (InspectorPopup) addRegionInspector(map, InspectorPopup);
}

export function Gartta() {
    const containerRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "map-error" | "data-error">("loading");

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const controller = new AbortController();
        const { signal } = controller;
        let map: MapLibreMap | undefined;

        const meetingLocations = fetchMeetingLocations(signal).catch((error) => {
            if (!signal.aborted) console.error("Error fetching Gambina data:", error);
            return null;
        });

        const initializeMap = async () => {
            const { LngLat, Map, NavigationControl, Popup, setWorkerUrl } = await import("maplibre-gl");
            if (signal.aborted) return;

            setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
            map = new Map({
                container,
                center: [30, 30],
                zoom: 2,
                minZoom: MIN_ZOOM,
                maxZoom: MAX_ZOOM,
                transformConstrain: ({ lng, lat }, zoom) => ({
                    center: new LngLat(lng, Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, lat))),
                    zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
                }),
                scrollZoom: true,
                zoomSnap: 0,
                dragRotate: false,
                touchPitch: false,
                attributionControl: false,
                style: {
                    version: 8,
                    sources: {
                        openstreetmap: {
                            type: "raster",
                            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
                            tileSize: 256,
                            maxzoom: MAX_ZOOM + 1,
                        },
                    },
                    layers: [{ id: "openstreetmap", type: "raster", source: "openstreetmap" }],
                },
            });
            map.touchZoomRotate.disableRotation();
            map.keyboard.disableRotation();
            map.addControl(new NavigationControl({ showCompass: false }), "top-left");

            let triedBundledBoundaries = false;
            let hasMeetingData = false;
            map.on("sourcedata", ({ sourceId, sourceDataType }) => {
                if (sourceId === BOUNDARIES_SOURCE && sourceDataType === "metadata") {
                    setStatus(hasMeetingData ? "ready" : "data-error");
                }
            });
            map.on("error", (event) => {
                if (signal.aborted) return;
                if ("sourceId" in event && event.sourceId === BOUNDARIES_SOURCE) {
                    const source = map?.getSource<GeoJSONSource>(BOUNDARIES_SOURCE);
                    if (source && !triedBundledBoundaries && !("tile" in event)) {
                        triedBundledBoundaries = true;
                        console.warn("Using bundled map boundaries:", event.error);
                        setStatus("loading");
                        void source.setData(BUNDLED_BOUNDARIES_PATH);
                        return;
                    }
                    setStatus("data-error");
                }
                console.error(event.error);
            });

            const [meetings] = await Promise.all([meetingLocations, map.once("style.load")]);
            if (signal.aborted) return;
            hasMeetingData = meetings !== null;
            if (!hasMeetingData) setStatus("data-error");
            addMeetingAreas(
                map,
                meetings,
                //process.env.NODE_ENV === "development" ? Popup : undefined,
            );
        };

        void initializeMap().catch((error) => {
            if (signal.aborted) return;
            console.error("Error initializing map:", error);
            map?.remove();
            map = undefined;
            setStatus("map-error");
        });

        return () => {
            controller.abort();
            map?.remove();
        };
    }, []);

    return (
        <div className="relative h-screen">
            <div ref={containerRef} className="h-full w-full bg-[#ddd]" />
            <a className="action-button absolute top-0 right-0 z-10 m-4" href="/poytakirja">
                Pöytäkirja
            </a>
            <div className="absolute bottom-0 right-0 z-10 bg-white p-1 text-xs leading-normal text-black">
                <p>
                    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                        © OpenStreetMap
                    </a>
                    {" | Ota yhteyttä tg:"}
                    <a href="https://t.me/samuhuovinen">@samuhuovinen</a>
                </p>
            </div>
            {status !== "ready" && (
                <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
                    {status === "loading" ? (
                        <span className="map-spinner" role="status" aria-label="Ladataan karttaa" />
                    ) : (
                        <p role="status" className="rounded bg-white px-3 py-2 text-black">
                            {status === "map-error" ? "Karttaa ei voitu ladata." : "Alueita ei voitu ladata."}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
