DO $$
DECLARE
  expected record;
BEGIN
  FOR expected IN
    SELECT * FROM (VALUES
      ('point-b', 'Point B', 21.0307::double precision, 105.8558::double precision),
      ('point-c', 'Point C', 21.0260::double precision, 105.8550::double precision),
      ('point-d', 'Point D', 21.0290::double precision, 105.8500::double precision),
      ('point-e', 'Point E', 21.0258::double precision, 105.8495::double precision)
    ) AS points(id, name, latitude, longitude)
  LOOP
    INSERT INTO public.delivery_points (id, name, latitude, longitude)
    VALUES (expected.id, expected.name, expected.latitude, expected.longitude)
    ON CONFLICT (id) DO NOTHING;

    PERFORM 1 FROM public.delivery_points p
      WHERE p.id = expected.id AND p.name = expected.name
        AND p.latitude = expected.latitude AND p.longitude = expected.longitude
      FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Delivery point % differs from the predefined catalogue', expected.id;
    END IF;
  END LOOP;
END
$$;
