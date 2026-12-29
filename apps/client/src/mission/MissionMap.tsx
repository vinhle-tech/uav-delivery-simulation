import { useEffect, useRef, useState } from "react";

import {
  CesiumWidget,
  ImageryLayer,
  OpenStreetMapImageryProvider,
  GridImageryProvider,
  Credit,
  EllipsoidTerrainProvider,
  Cartesian3,
  Color,
  Cartesian2,
  ConstantProperty,
  ConstantPositionProperty,
  Entity,
} from "cesium";

import type { DeliveryPoint, Drone, Execution, Point } from "./mission-client";

type Props = {
  drones: Drone[];
  executions: Execution[];
  selected: string;
  dockedIds: string[];
  deliveryPoints: DeliveryPoint[];
  station?: Pick<Drone, "latitude" | "longitude">;
  selectedDestination?: string;
  onError: (s: string) => void;
};

const at = (p: Point) => Cartesian3.fromDegrees(p.lon, p.lat, p.altitudeM);
const routeIds = ["uav-01", "uav-02", "uav-03"];
const mapColor = (style: CSSStyleDeclaration, token: string, fallback: Color) =>
  Color.fromCssColorString(style.getPropertyValue(token).trim()) ?? fallback;

export default function MissionMap({
  drones,
  executions,
  selected,
  dockedIds,
  deliveryPoints,
  station,
  selectedDestination,
  onError,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<CesiumWidget | null>(null);
  const [mapFallback, setMapFallback] = useState(false);

  const refs = useRef({
    drones,
    executions,
  });

  const markers = useRef<Map<string, Entity>>(new Map());
  const catalogMarkers = useRef<Set<string>>(new Set());
  const stationCentered = useRef(false);

  refs.current = {
    drones,
    executions,
  };

  const err = useRef(onError);
  err.current = onError;

  // Tim execution cua UAV
  function findExecution(id: string) {
    return refs.current.executions.find((e) => e.drone_id === id);
  }

  // Tim trang thai hien tai cua UAV
  function findDrone(id: string) {
    return refs.current.drones.find((d) => d.id === id);
  }

  function isParked(id: string) {
    return dockedIds.includes(id);
  }

  function getDisplayPosition(id: string) {
    const execution = findExecution(id);
    const drone = findDrone(id);
    if (drone && isParked(id)) {
      return { lat: Number(drone.latitude), lon: Number(drone.longitude), altitudeM: execution?.config?.home.altitudeM ?? 0 };
    }
    return execution?.snapshot?.position;
  }

  // Tuyen bay hien thi
  function getDisplayRoute(id: string) {
    if (isParked(id) && id !== selected) {
      return [];
    }

    const execution = findExecution(id);

    if (!execution?.config || !execution.snapshot) {
      return [];
    }

    if (execution.mission_status === "READY") {
      return [];
    }

    const config = execution.config;

    return [
      config.home,
      ...config.waypoints.map((w) => w.position),
      config.delivery,
    ].map(at);
  }

  useEffect(() => {
    let v: CesiumWidget | undefined;
    let removeErrorListener: (() => void) | undefined;

    try {
      if (!container.current) return;

      const desktop = Boolean(window.uavDesktop);
      const imagery = new OpenStreetMapImageryProvider({
        url: "https://tile.openstreetmap.org/",
        ...(desktop && {
          credit: new Credit('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors', true),
        }),
      });
      const baseLayer = new ImageryLayer(imagery);
      const widget = new CesiumWidget(container.current, {
        baseLayer,
        terrainProvider: new EllipsoidTerrainProvider(),

        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
      });
      v = widget;
      viewer.current = widget;
      if (desktop) {
        let failures = 0;
        let lastFailureAt = -Infinity;
        let switching = false;
        removeErrorListener = imagery.errorEvent.addEventListener((failure) => {
          failure.retry = false;
          if (switching) return;
          const now = performance.now();
          failures = now - lastFailureAt <= 8000 ? failures + 1 : 1;
          lastFailureAt = now;
          const status = failure.error?.statusCode;
          if (status !== 403 && status !== 429 && failures < 3) return;
          switching = true;
          // Defer removal until Cesium finishes processing the failed tile.
          queueMicrotask(() => {
            if (widget.isDestroyed()) return;
            widget.imageryLayers.remove(baseLayer);
            widget.imageryLayers.addImageryProvider(new GridImageryProvider({
              color: Color.fromCssColorString("#9db5c7"),
              glowColor: Color.TRANSPARENT,
              backgroundColor: Color.fromCssColorString("#edf5fa"),
            }), 0);
            setMapFallback(true);
            widget.scene.requestRender();
          });
        });
      }
    } catch (e) {
      err.current(e instanceof Error ? e.message : String(e));

      if (v && !v.isDestroyed()) {
        v.destroy();
      }

      viewer.current = null;
    }

    return () => {
      removeErrorListener?.();
      if (v && !v.isDestroyed()) {
        v.destroy();
      }

      viewer.current = null;
      markers.current.clear();
      catalogMarkers.current.clear();
      stationCentered.current = false;
    };
  }, []);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    const style = getComputedStyle(v.container);
    const lightLabel = {
      fillColor: mapColor(style, "--text", Color.BLACK),
      backgroundColor: mapColor(style, "--card", Color.WHITE).withAlpha(0.95),
      showBackground: true,
    };
    if (station) {
      const lon = Number(station.longitude), lat = Number(station.latitude);
      const marker = v.entities.getById("station-marker") ?? v.entities.add({
        id: "station-marker",
        point: { color: lightLabel.fillColor, outlineColor: Color.WHITE, outlineWidth: 2, pixelSize: 11 },
        label: { ...lightLabel, text: "Station-01", font: "13px sans-serif", pixelOffset: new Cartesian2(0, 18) },
      });
      marker.position = new ConstantPositionProperty(Cartesian3.fromDegrees(lon, lat));
      if (!stationCentered.current) {
        v.camera.setView({ destination: Cartesian3.fromDegrees(lon, lat, 1900) });
        stationCentered.current = true;
      }
    }
    const ids = new Set(deliveryPoints.map(point => "catalog-" + point.id));
    for (const id of catalogMarkers.current) {
      if (!ids.has(id)) v.entities.removeById(id);
    }
    for (const point of deliveryPoints) {
      const id = "catalog-" + point.id;
      const highlighted = selectedDestination === point.id;
      const marker = v.entities.getById(id) ?? v.entities.add({
        id,
        point: { outlineColor: Color.WHITE, outlineWidth: 2 },
        label: { ...lightLabel, font: "13px sans-serif", pixelOffset: new Cartesian2(0, -16) },
      });
      marker.position = new ConstantPositionProperty(Cartesian3.fromDegrees(point.longitude, point.latitude));
      if (marker.point) {
        marker.point.color = new ConstantProperty(highlighted
          ? mapColor(style, "--warning-ink", Color.ORANGE)
          : mapColor(style, "--primary", Color.ROYALBLUE));
        marker.point.pixelSize = new ConstantProperty(highlighted ? 15 : 9);
      }
      if (marker.label) marker.label.text = new ConstantProperty(point.name);
    }
    catalogMarkers.current = ids;
    v.scene.requestRender();
  }, [deliveryPoints, station, selectedDestination]);

  // Dong bo marker khi Backend cap nhat
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    const style = getComputedStyle(v.container);
    const lightLabel = {
      fillColor: mapColor(style, "--text", Color.BLACK),
      backgroundColor: mapColor(style, "--card", Color.WHITE).withAlpha(0.95),
      showBackground: true,
    };
    for (const id of markers.current.keys()) {
      if (drones.some(d => d.id === id && d.runtime_kind)) continue;
      for (const suffix of ["", "-route", "-delivery"]) v.entities.removeById(id + suffix);
      markers.current.delete(id);
    }
    for (const { id, runtime_kind } of drones) {
      if (!runtime_kind || markers.current.has(id)) continue;
      const color = routeIds.includes(id) ? mapColor(style, "--route-" + id, Color.WHITE) : Color.WHITE;

      // Marker UAV
      const marker = v.entities.add({
        id,
        show: false,

        point: {
          pixelSize: 15,
          color,
          outlineColor: Color.WHITE,
          outlineWidth: 2,
        },

        box: {
          dimensions: new Cartesian3(5, 3, 1),
          material: color.withAlpha(0.85),
        },

        label: {
          ...lightLabel,
          text: id.toUpperCase(),
          font: "14px sans-serif",
          pixelOffset: new Cartesian2(0, -20),
        },
      });

      markers.current.set(id, marker);

      // Tuyen bay
      v.entities.add({
        id: id + "-route",
        show: false,

        polyline: {

          width: 3,
          material: color.withAlpha(0.75),
        },
      });

      v.entities.add({
        id: id + "-delivery",
        show: false,
        point: { pixelSize: 9, color },
        label: {
          ...lightLabel,
          text: id.toUpperCase(), font: "11px sans-serif",
          pixelOffset: new Cartesian2(0, 16),
        },
      });
    }
    for (const [id, marker] of markers.current) {
      const execution = findExecution(id);
      const parked = isParked(id);

      const position = getDisplayPosition(id);
      marker.show = !!position;
      if (position) marker.position = new ConstantPositionProperty(at(position));

      // UAV dang duoc chon co marker lon hon
      if (marker.point) {
        marker.point.pixelSize = new ConstantProperty(
          id === selected ? 19 : 13,
        );
      }

      // Tach nhan de hai UAV tai HOME
      // khong bi che ten len nhau
      if (marker.label) {
        marker.label.pixelOffset = new ConstantProperty(
          parked
            ? new Cartesian2((dockedIds.indexOf(id) - (dockedIds.length - 1) / 2) * 65, -25)
            : new Cartesian2(0, -20),
        );
      }

      const route = viewer.current?.entities.getById(id + "-route");

      if (route) {
        const positions = getDisplayRoute(id);
        route.show = positions.length >= 2;
        if (route.polyline) route.polyline.positions = new ConstantProperty(positions);
      }

      const delivery = viewer.current?.entities.getById(id + "-delivery");

      if (delivery) {
        delivery.show = (!parked || id === selected) && !!execution?.config?.delivery;
        if (execution?.config?.delivery) delivery.position = new ConstantPositionProperty(at(execution.config.delivery));
      }
    }

    viewer.current?.scene.requestRender();
  }, [drones, executions, selected, dockedIds]);

  // Camera di chuyen den dung vi tri hien thi
  function focus() {
    const position = getDisplayPosition(selected);

    if (!position) return;

    viewer.current?.camera.flyTo({
      destination: Cartesian3.fromDegrees(position.lon, position.lat, 950),
      duration: 0.6,
    });
  }

  return (
    <div className="map-wrap">
      <div ref={container} className="cesium-container" />

      <button className="overview-btn" onClick={focus}>
        Đến UAV đang chọn
      </button>
      {mapFallback && (
        <p className="map-source-notice" role="status">
          Bản đồ nền tạm thời không khả dụng. Vị trí UAV, điểm giao hàng và tuyến bay vẫn hiển thị.
        </p>
      )}
      {drones.some(drone => routeIds.includes(drone.id)) && (
        <ul className="map-legend" aria-label="Màu tuyến UAV">
          {routeIds.filter(id => drones.some(drone => drone.id === id)).map(id => (
            <li key={id} className={id}>{id.toUpperCase()}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
