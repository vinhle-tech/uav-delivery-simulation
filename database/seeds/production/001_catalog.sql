INSERT INTO public.stations (id,name,latitude,longitude)
VALUES ('station-01','Trạm UAV',21.0285,105.8542);

INSERT INTO public.drone_models (id,name,max_payload_kg,cruise_speed_mps)
VALUES ('model-q1','Quadcopter',1.50,6.00);

INSERT INTO public.delivery_points (id,name,latitude,longitude)
VALUES ('point-a','Point A',21.0300,105.8600);

INSERT INTO public.drones (id,model_id,station_id,battery_pct,status)
VALUES ('uav-01','model-q1','station-01',90,'AVAILABLE'),
       ('uav-02','model-q1','station-01',35,'AVAILABLE'),
       ('uav-03','model-q1','station-01',85,'MAINTENANCE');

-- UAV-02 starts at its software pad. UAV-03 and UAV-01 retain ADMIN pad checks.
INSERT INTO public.drone_events (drone_id,event_type,details)
SELECT d.id,'SOFTWARE_DOCK_INITIALIZED',jsonb_build_object(
  'source','SIMULATED_COMMISSIONING','stationId',s.id,'lat',s.latitude,'lon',s.longitude
)
FROM public.drones d JOIN public.stations s ON s.id=d.station_id
WHERE d.id='uav-02';
