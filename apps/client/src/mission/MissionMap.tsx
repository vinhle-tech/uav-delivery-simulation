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
  CallbackPositionProperty,
  CallbackProperty,
  Entity,
} from "cesium";

import type { Drone, Execution, Point } from "./mission-client";

type Props = {
  drones: Drone[];
  executions: Execution[];
  selected: string;
  onError: (s: string) => void;
};

const UAV_IDS = ["uav-01", "uav-02"];

const at = (p: Point) => Cartesian3.fromDegrees(p.lon, p.lat, p.altitudeM);

export default function MissionMap({
  drones,
  executions,
  selected,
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

  // UAV da ket thuc mission va san sang
  function isParked(id: string): boolean {
    const drone = findDrone(id);
    const execution = findExecution(id);

    if (drone?.status !== "AVAILABLE") {
      return false;
    }

    return (
      !execution ||
      execution.mission_status === "COMPLETED" ||
      execution.mission_status === "FAILED"
    );
  }

  // Vi tri hien thi cua UAV
  function getDisplayPosition(id: string) {
    const execution = findExecution(id);

    if (!execution?.config) {
      return undefined;
    }

    // UAV san sang sau khi ket thuc mission:
    // hien thi tai tram xuat phat
    if (isParked(id)) {
      return execution.config.home;
    }

    // UAV dang hoat dong hoac gap su co:
    // su dung vi tri snapshot
    return execution.snapshot?.position ?? execution.config.home;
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
      });

      viewer.current = v;

      v.camera.setView({
        destination: Cartesian3.fromDegrees(105.8542, 21.0285, 1900),
      });

      for (const id of UAV_IDS) {
        const color = id === "uav-01" ? Color.YELLOW : Color.CYAN;

        // Marker UAV
        const marker = v.entities.add({
          id,
          show: false,

          position: new CallbackPositionProperty(() => {
            const position = getDisplayPosition(id);

            return position ? at(position) : Cartesian3.ZERO;
          }, false),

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
            positions: new CallbackProperty(() => getDisplayRoute(id), false),

            width: 3,
            material: color.withAlpha(0.75),
          },
        });

        // Tram xuat phat va diem giao hang
        for (const key of ["home", "delivery"] as const) {
          v.entities.add({
            id: id + "-" + key,
            show: false,

            position: new CallbackPositionProperty(() => {
              const position = findExecution(id)?.config?.[key];

              return position ? at(position) : Cartesian3.ZERO;
            }, false),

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
    for (const [id, marker] of markers.current) {
      const execution = findExecution(id);
      const parked = isParked(id);

      marker.show = !!getDisplayPosition(id);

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
            ? new Cartesian2(id === "uav-01" ? -50 : 50, -25)
            : new Cartesian2(0, -20),
        );
      }

      const route = viewer.current?.entities.getById(id + "-route");

      if (route) {
        route.show = marker.show && !parked && getDisplayRoute(id).length >= 2;
      }

      const home = viewer.current?.entities.getById(id + "-home");

      if (home) {
        home.show = !!execution?.config?.home;
      }

      const delivery = viewer.current?.entities.getById(id + "-delivery");

      if (delivery) {
        delivery.show = marker.show && !parked && !!execution?.config?.delivery;
      }
    }

    viewer.current?.scene.requestRender();
  }, [drones, executions, selected]);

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
