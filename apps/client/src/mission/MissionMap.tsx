import { useEffect, useRef } from "react";

import {
  Viewer,
  ImageryLayer,
  OpenStreetMapImageryProvider,
  EllipsoidTerrainProvider,
  Cartesian3,
  Color,
  Cartesian2,
  ConstantProperty,
  ConstantPositionProperty,
  Entity,
} from "cesium";

import type { Drone, Execution, Point } from "./mission-client";

type Props = {
  drones: Drone[];
  executions: Execution[];
  selected: string;
  dockedIds: string[];
  onError: (s: string) => void;
};

const at = (p: Point) => Cartesian3.fromDegrees(p.lon, p.lat, p.altitudeM);

export default function MissionMap({
  drones,
  executions,
  selected,
  dockedIds,
  onError,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);

  const refs = useRef({
    drones,
    executions,
  });

  const markers = useRef<Map<string, Entity>>(new Map());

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
    if (isParked(id)) {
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
    let v: Viewer | undefined;

    try {
      if (!container.current) return;

      v = new Viewer(container.current, {
        baseLayer: new ImageryLayer(
          new OpenStreetMapImageryProvider({
            url: "https://tile.openstreetmap.org/",
          }),
        ),
        terrainProvider: new EllipsoidTerrainProvider(),

        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        infoBox: false,
        selectionIndicator: false,
        fullscreenButton: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
      });

      viewer.current = v;

      v.camera.setView({
        destination: Cartesian3.fromDegrees(105.8542, 21.0285, 1900),
      });

    } catch (e) {
      err.current(e instanceof Error ? e.message : String(e));

      if (v && !v.isDestroyed()) {
        v.destroy();
      }

      viewer.current = null;
    }

    return () => {
      if (v && !v.isDestroyed()) {
        v.destroy();
      }

      viewer.current = null;
      markers.current.clear();
    };
  }, []);

  // Dong bo marker khi Backend cap nhat
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    for (const id of markers.current.keys()) {
      if (drones.some(d => d.id === id && d.runtime_kind)) continue;
      for (const suffix of ["", "-route", "-home", "-delivery"]) v.entities.removeById(id + suffix);
      markers.current.delete(id);
    }
    for (const [index, { id, runtime_kind }] of drones.entries()) {
      if (!runtime_kind || markers.current.has(id)) continue;
      const color = runtime_kind === "HARDWARE" ? Color.YELLOW : index === 1 ? Color.CYAN : Color.LIME;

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
          text: id.toUpperCase(),
          font: "14px sans-serif",
          showBackground: true,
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

      // Tram xuat phat va diem giao hang
      for (const key of ["home", "delivery"] as const) {
        v.entities.add({
          id: id + "-" + key,
          show: false,

          point: {
            pixelSize: 9,
            color: key === "home" ? Color.LIME : Color.ORANGE,
          },

          label: {
            text: id + " " + key,
            font: "11px sans-serif",
            showBackground: true,
          },
        });
      }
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
        route.show = marker.show && !parked && positions.length >= 2;
        if (route.polyline) route.polyline.positions = new ConstantProperty(positions);
      }

      const home = viewer.current?.entities.getById(id + "-home");

      if (home) {
        home.show = !!execution?.config?.home;
        if (execution?.config?.home) home.position = new ConstantPositionProperty(at(execution.config.home));
      }

      const delivery = viewer.current?.entities.getById(id + "-delivery");

      if (delivery) {
        delivery.show = marker.show && !parked && !!execution?.config?.delivery;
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
    </div>
  );
}
